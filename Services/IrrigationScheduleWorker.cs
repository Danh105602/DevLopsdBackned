using Microsoft.EntityFrameworkCore;
using WebApplication1.Data;
using WebApplication1.Models;

namespace WebApplication1.Services;

public sealed class IrrigationScheduleWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<IrrigationScheduleWorker> _logger;

    public IrrigationScheduleWorker(
        IServiceScopeFactory scopeFactory,
        ILogger<IrrigationScheduleWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(30));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await EvaluateSchedulesAsync(DateTime.UtcNow, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Lỗi kiểm tra lịch tưới tự động.");
            }
        }
    }

    public async Task EvaluateSchedulesAsync(DateTime utcNow, CancellationToken cancellationToken = default)
    {
        var vnNow = utcNow.AddHours(7);
        var todayKey = vnNow.ToString("yyyy-MM-dd");
        var currentHm = vnNow.ToString("HH:mm");
        var isoDay = vnNow.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)vnNow.DayOfWeek;

        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var weatherService = scope.ServiceProvider.GetRequiredService<IWeatherService>();
        var publisher = scope.ServiceProvider.GetRequiredService<SensorRealtimePublisher>();
        var mqtt = scope.ServiceProvider.GetRequiredService<IMqttPumpPublisher>();

        var dueSchedules = await db.IrrigationSchedules
            .Include(s => s.SensorDevice)
            .ThenInclude(d => d!.Field)
            .ThenInclude(f => f!.Farm)
            .Where(s => s.IsEnabled
                        && s.StartTimeLocal == currentHm
                        && s.LastTriggeredDateLocal != todayKey)
            .ToListAsync(cancellationToken);

        if (dueSchedules.Count == 0) return;

        foreach (var schedule in dueSchedules)
        {
            var days = schedule.DaysOfWeek
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            if (!days.Contains(isoDay.ToString(), StringComparer.Ordinal))
                continue;

            schedule.LastTriggeredDateLocal = todayKey;

            var device = schedule.SensorDevice;
            if (device is null || !device.IsActive)
            {
                schedule.LastRunStatus = "Bỏ qua: thiết bị không hoạt động.";
                continue;
            }

            if (device.PumpEmergencyStopped)
            {
                schedule.LastRunStatus = "Bỏ qua: thiết bị đang dừng khẩn cấp (E-Stop).";
                continue;
            }

            if (device.PumpDesiredOn)
            {
                schedule.LastRunStatus = "Bỏ qua: máy bơm đang chạy.";
                continue;
            }

            if (device.PumpNextAllowedAtUtc > utcNow)
            {
                schedule.LastRunStatus = "Bỏ qua: máy bơm đang trong thời gian nghỉ (cooldown).";
                continue;
            }

            // Check latest soil moisture threshold skip
            if (schedule.MaxSoilMoisturePercent.HasValue)
            {
                var latestSoil = await db.SensorReadings.AsNoTracking()
                    .Where(r => r.SensorDeviceId == device.Id && r.SoilMoisturePercent.HasValue)
                    .OrderByDescending(r => r.MeasuredAtUtc)
                    .Select(r => r.SoilMoisturePercent)
                    .FirstOrDefaultAsync(cancellationToken);

                if (latestSoil.HasValue && latestSoil.Value >= schedule.MaxSoilMoisturePercent.Value)
                {
                    schedule.LastRunStatus = $"Bỏ qua thông minh: độ ẩm đất hiện tại {latestSoil.Value:0.#}% >= ngưỡng {schedule.MaxSoilMoisturePercent.Value:0.#}%.";
                    continue;
                }
            }

            // Check forecast rain probability skip
            if (schedule.SkipIfRainProbabilityAtLeast.HasValue)
            {
                var farm = device.Field?.Farm;
                if (farm?.Latitude is not null && farm.Longitude is not null)
                {
                    try
                    {
                        var weather = await weatherService.GetFarmWeatherAsync(
                            farm.Id,
                            farm.Name,
                            string.IsNullOrWhiteSpace(farm.Address) ? farm.Location : farm.Address,
                            farm.Latitude.Value,
                            farm.Longitude.Value,
                            cancellationToken);

                        if (weather is not null)
                        {
                            var todayRain = Math.Max(
                                weather.Current.RainProbabilityPercent,
                                weather.Forecast.FirstOrDefault()?.RainProbabilityPercent ?? 0);

                            if (todayRain >= schedule.SkipIfRainProbabilityAtLeast.Value)
                            {
                                schedule.LastRunStatus = $"Bỏ qua do dự báo mưa ({todayRain}% >= {schedule.SkipIfRainProbabilityAtLeast.Value}%).";
                                continue;
                            }
                        }
                    }
                    catch
                    {
                        // Do not block scheduled irrigation if weather API is temporarily unreachable
                    }
                }
            }

            // Trigger pump safely
            device.PumpMaxRunSeconds = Math.Clamp(schedule.DurationSeconds, 10, 1800);
            device.PumpDesiredOn = true;
            device.PumpStartedAtUtc = utcNow;
            device.PumpStateChangedAtUtc = utcNow;
            device.PumpLastReason = $"Lịch tưới '{schedule.Name}' kích hoạt lúc {currentHm} ({schedule.DurationSeconds}s).";
            schedule.LastRunStatus = $"Đã bật bơm lúc {currentHm} trong {schedule.DurationSeconds}s.";

            publisher.QueuePumpState(device);
            _ = mqtt.PublishPumpStateAsync(device, cancellationToken);
        }

        await db.SaveChangesAsync(cancellationToken);
    }
}
