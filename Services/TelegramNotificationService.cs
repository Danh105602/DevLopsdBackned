using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace WebApplication1.Services;

public sealed class TelegramOptions
{
    public const string SectionName = "Telegram";
    public string? BotToken { get; set; }
    public string? ChatId { get; set; }
}

public interface ITelegramNotificationService
{
    bool IsConfigured { get; }
    string? MaskedChatId { get; }
    Task<(bool Sent, string Message)> SendAsync(string text, CancellationToken cancellationToken = default);
}

public sealed class TelegramNotificationService : ITelegramNotificationService
{
    private readonly HttpClient _httpClient;
    private readonly TelegramOptions _options;
    private readonly ILogger<TelegramNotificationService> _logger;

    public TelegramNotificationService(
        HttpClient httpClient,
        IOptions<TelegramOptions> options,
        ILogger<TelegramNotificationService> logger)
    {
        _httpClient = httpClient;
        _options = options.Value;
        _logger = logger;
    }

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(_options.BotToken) &&
        !string.IsNullOrWhiteSpace(_options.ChatId);

    public string? MaskedChatId
    {
        get
        {
            if (string.IsNullOrWhiteSpace(_options.ChatId)) return null;
            var id = _options.ChatId.Trim();
            return id.Length <= 4 ? id : $"{id[..2]}***{id[^2..]}";
        }
    }

    public async Task<(bool Sent, string Message)> SendAsync(string text, CancellationToken cancellationToken = default)
    {
        if (!IsConfigured)
            return (false, "Telegram Bot chưa được cấu hình (thiếu Telegram__BotToken hoặc Telegram__ChatId).");

        try
        {
            var url = $"https://api.telegram.org/bot{_options.BotToken!.Trim()}/sendMessage";
            var payload = JsonSerializer.Serialize(new
            {
                chat_id = _options.ChatId!.Trim(),
                text,
                parse_mode = "HTML",
                disable_web_page_preview = true
            });

            using var content = new StringContent(payload, Encoding.UTF8, "application/json");
            using var response = await _httpClient.PostAsync(url, content, cancellationToken);
            if (response.IsSuccessStatusCode)
                return (true, "Đã gửi thông báo Telegram thành công.");

            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            _logger.LogWarning("Telegram API returned {StatusCode}: {Body}", (int)response.StatusCode, body);
            return (false, $"Telegram trả lỗi HTTP {(int)response.StatusCode}. Kiểm tra lại BotToken và ChatId.");
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            _logger.LogWarning(ex, "Failed to send Telegram notification.");
            return (false, "Không kết nối được tới Telegram Bot API.");
        }
    }
}
