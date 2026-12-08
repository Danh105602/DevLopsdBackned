using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WebApplication1.Services;

namespace WebApplication1.Controllers;

[ApiController]
[Route("api/notifications")]
[Authorize]
public sealed class NotificationsController : ControllerBase
{
    private readonly ITelegramNotificationService _telegram;

    public NotificationsController(ITelegramNotificationService telegram) => _telegram = telegram;

    [HttpGet("telegram/status")]
    public IActionResult TelegramStatus() => Ok(new
    {
        configured = _telegram.IsConfigured,
        chatIdMasked = _telegram.MaskedChatId,
        hint = _telegram.IsConfigured
            ? null
            : "Thêm biến môi trường Telegram__BotToken và Telegram__ChatId trên Render (hoặc appsettings) để tự động nhận cảnh báo IoT khẩn cấp qua Telegram."
    });

    [HttpPost("telegram/test")]
    [Authorize(Policy = "AdminOnly")]
    public async Task<IActionResult> SendTelegramTest(CancellationToken cancellationToken)
    {
        if (!_telegram.IsConfigured)
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new
            {
                sent = false,
                message = "Telegram Bot chưa được cấu hình. Hãy thiết lập Telegram__BotToken và Telegram__ChatId."
            });

        var username = User.Identity?.Name ?? "Admin";
        var nowVn = DateTime.UtcNow.AddHours(7).ToString("dd/MM/yyyy HH:mm:ss");
        var message = $"🌱 <b>SmartFarm Alert Test</b>\n" +
                      $"Kết nối thông báo Telegram hoạt động ổn định!\n" +
                      $"👤 Người gửi: <code>{username}</code>\n" +
                      $"🕒 Thời gian: {nowVn} (GMT+7)";

        var (sent, detail) = await _telegram.SendAsync(message, cancellationToken);
        return sent ? Ok(new { sent, message = detail }) : StatusCode(StatusCodes.Status502BadGateway, new { sent, message = detail });
    }
}
