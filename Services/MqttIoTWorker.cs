using System.Buffers;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;
using MQTTnet;
using MQTTnet.Protocol;
using WebApplication1.DTOs.Sensors;
using WebApplication1.Models;

namespace WebApplication1.Services;

public sealed class MqttOptions
{
    public const string SectionName = "Mqtt";
    public string? Host { get; set; }
    public int Port { get; set; } = 8883;
    public bool UseTls { get; set; } = true;
    public string? Username { get; set; }
    public string? Password { get; set; }
    public string TopicPrefix { get; set; } = "smartfarm";
    public string ClientId { get; set; } = "smartfarm-backend";
}

public interface IMqttPumpPublisher
{
    bool IsConfigured { get; }
    bool IsConnected { get; }
    string TopicPrefix { get; }
    string? BrokerSummary { get; }
    Task PublishPumpStateAsync(SensorDevice device, CancellationToken cancellationToken = default);
}

public sealed class MqttIoTWorker : BackgroundService, IMqttPumpPublisher
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly SensorDeviceRateLimiter _rateLimiter;
    private readonly MqttOptions _options;
    private readonly ILogger<MqttIoTWorker> _logger;
    private readonly SemaphoreSlim _connectLock = new(1, 1);
    private IMqttClient? _client;

    public MqttIoTWorker(
        IServiceScopeFactory scopeFactory,
        SensorDeviceRateLimiter rateLimiter,
        IOptions<MqttOptions> options,
        ILogger<MqttIoTWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _rateLimiter = rateLimiter;
        _options = options.Value;
        _logger = logger;
    }

    public bool IsConfigured => !string.IsNullOrWhiteSpace(_options.Host);
    public bool IsConnected => _client?.IsConnected == true;
    public string TopicPrefix => string.IsNullOrWhiteSpace(_options.TopicPrefix)
        ? "smartfarm"
        : _options.TopicPrefix.Trim().Trim('/');

    public string? BrokerSummary => IsConfigured
        ? $"{(_options.UseTls ? "mqtts" : "mqtt")}://{_options.Host!.Trim()}:{_options.Port}"
        : null;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!IsConfigured)
        {
            _logger.LogInformation("MQTT Broker chưa cấu hình (Mqtt:Host trống). MqttIoTWorker ở chế độ chờ.");
            return;
        }

        var factory = new MqttClientFactory();
        _client = factory.CreateMqttClient();
        _client.ApplicationMessageReceivedAsync += HandleTelemetryMessageAsync;

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (!_client.IsConnected)
                {
                    await ConnectAndSubscribeAsync(stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Không thể kết nối MQTT Broker {Broker}. Thử lại sau 15 giây.", BrokerSummary);
            }

            try
            {
                await Task.Delay(TimeSpan.FromSeconds(15), stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
        }

        if (_client.IsConnected)
        {
            try
            {
                await _client.DisconnectAsync(new MqttClientDisconnectOptionsBuilder().Build(), CancellationToken.None);
            }
            catch
            {
                // Ignore disconnect failure on shutdown
            }
        }
    }

    public async Task PublishPumpStateAsync(SensorDevice device, CancellationToken cancellationToken = default)
    {
        if (!IsConfigured || _client is null || !_client.IsConnected) return;

        var topic = $"{TopicPrefix}/{device.DeviceCode}/pump";
        var payload = JsonSerializer.Serialize(new
        {
            deviceCode = device.DeviceCode,
            pumpDesiredOn = device.PumpDesiredOn,
            pumpEmergencyStopped = device.PumpEmergencyStopped,
            irrigationMode = device.IrrigationMode,
            pumpMaxRunSeconds = device.PumpMaxRunSeconds,
            pumpLastReason = device.PumpLastReason,
            publishedAtUtc = DateTime.UtcNow
        }, JsonOptions);

        var message = new MqttApplicationMessageBuilder()
            .WithTopic(topic)
            .WithPayload(payload)
            .WithQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce)
            .WithRetainFlag(true)
            .Build();

        try
        {
            await _client.PublishAsync(message, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không thể publish lệnh bơm MQTT tới topic {Topic}", topic);
        }
    }

    private async Task ConnectAndSubscribeAsync(CancellationToken cancellationToken)
    {
        if (_client is null) return;
        await _connectLock.WaitAsync(cancellationToken);
        try
        {
            if (_client.IsConnected) return;

            var clientId = $"{(string.IsNullOrWhiteSpace(_options.ClientId) ? "smartfarm-backend" : _options.ClientId)}-{Environment.MachineName}";
            var builder = new MqttClientOptionsBuilder()
                .WithTcpServer(_options.Host!.Trim(), _options.Port)
                .WithClientId(clientId)
                .WithCleanSession();

            if (!string.IsNullOrWhiteSpace(_options.Username))
            {
                builder.WithCredentials(_options.Username, _options.Password ?? string.Empty);
            }

            if (_options.UseTls)
            {
                builder.WithTlsOptions(tls => tls.UseTls());
            }

            await _client.ConnectAsync(builder.Build(), cancellationToken);

            var telemetryTopic = $"{TopicPrefix}/+/telemetry";
            var subscribeOptions = new MqttClientSubscribeOptionsBuilder()
                .WithTopicFilter(f => f
                    .WithTopic(telemetryTopic)
                    .WithQualityOfServiceLevel(MqttQualityOfServiceLevel.AtLeastOnce))
                .Build();

            await _client.SubscribeAsync(subscribeOptions, cancellationToken);
            _logger.LogInformation("MQTT Worker đã kết nối {Broker} và subscribe topic {Topic}", BrokerSummary, telemetryTopic);
        }
        finally
        {
            _connectLock.Release();
        }
    }

    private async Task HandleTelemetryMessageAsync(MqttApplicationMessageReceivedEventArgs e)
    {
        try
        {
            var topic = e.ApplicationMessage.Topic ?? string.Empty;
            var segments = topic.Split('/', StringSplitOptions.RemoveEmptyEntries);
            // Expect {TopicPrefix}/{deviceCode}/telemetry
            if (segments.Length < 3 || !string.Equals(segments[^1], "telemetry", StringComparison.OrdinalIgnoreCase))
                return;

            var deviceCodeFromTopic = segments[^2];
            var rawJson = Encoding.UTF8.GetString(e.ApplicationMessage.Payload.ToArray());
            if (string.IsNullOrWhiteSpace(rawJson)) return;

            var msg = JsonSerializer.Deserialize<MqttTelemetryMessage>(rawJson, JsonOptions);
            if (msg is null || string.IsNullOrWhiteSpace(msg.ApiKey))
            {
                _logger.LogWarning("MQTT telemetry bị từ chối vì thiếu apiKey trên topic {Topic}", topic);
                return;
            }

            var deviceCode = string.IsNullOrWhiteSpace(msg.DeviceCode) ? deviceCodeFromTopic : msg.DeviceCode.Trim();

            using var scope = _scopeFactory.CreateScope();
            var deviceService = scope.ServiceProvider.GetRequiredService<ISensorDeviceService>();
            var telemetryService = scope.ServiceProvider.GetRequiredService<ISensorTelemetryService>();

            var device = await deviceService.AuthenticateAsync(deviceCode, msg.ApiKey);
            if (device is null)
            {
                _logger.LogWarning("MQTT telemetry xác thực thất bại cho thiết bị {DeviceCode}", deviceCode);
                return;
            }

            if (!_rateLimiter.TryAcquire(device.Id))
            {
                _logger.LogWarning("MQTT telemetry vượt giới hạn tần suất cho thiết bị {DeviceCode}", deviceCode);
                return;
            }

            var ingestDto = new SensorReadingIngestDto
            {
                DeviceCode = deviceCode,
                MessageId = string.IsNullOrWhiteSpace(msg.MessageId) ? $"mqtt-{Guid.NewGuid():N}" : msg.MessageId.Trim(),
                MeasuredAtUtc = msg.MeasuredAtUtc == default ? DateTime.UtcNow : msg.MeasuredAtUtc,
                TemperatureC = msg.TemperatureC,
                AirHumidityPercent = msg.AirHumidityPercent,
                SoilMoisturePercent = msg.SoilMoisturePercent,
                PH = msg.PH,
                LightLux = msg.LightLux
            };

            await telemetryService.IngestAsync(device, ingestDto);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Lỗi xử lý bản tin MQTT trên topic {Topic}", e.ApplicationMessage.Topic);
        }
    }

    private sealed class MqttTelemetryMessage
    {
        public string? DeviceCode { get; set; }
        public string? ApiKey { get; set; }
        public string? MessageId { get; set; }
        public DateTime MeasuredAtUtc { get; set; }
        public decimal? TemperatureC { get; set; }
        public decimal? AirHumidityPercent { get; set; }
        public decimal? SoilMoisturePercent { get; set; }
        public decimal? PH { get; set; }
        public decimal? LightLux { get; set; }
    }
}
