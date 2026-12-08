using Microsoft.EntityFrameworkCore;
using WebApplication1.Data;
using WebApplication1.Models;

namespace WebApplication1.Services;

public interface IIrrigationService
{
    Task<SensorDevice?> GetAsync(int deviceId, CancellationToken cancellationToken = default);
    Task<SensorDevice?> UpdateSettingsAsync(int deviceId, string mode, decimal soilThreshold, int maxRunSeconds, int cooldownSeconds, CancellationToken cancellationToken = default);
    Task<(SensorDevice? Device, string? Error)> SetManualPumpAsync(int deviceId, bool on, CancellationToken cancellationToken = default);
    Task<SensorDevice?> EmergencyStopAsync(int deviceId, CancellationToken cancellationToken = default);
    Task<SensorDevice?> ResetEmergencyStopAsync(int deviceId, CancellationToken cancellationToken = default);
    Task<SensorDevice?> GetSafePumpCommandAsync(int deviceId, CancellationToken cancellationToken = default);
    Task EvaluateReadingAsync(int deviceId, SensorReading reading, CancellationToken cancellationToken = default);
    Task EnforceRuntimeLimitsAsync(CancellationToken cancellationToken);
}

public sealed class IrrigationService : IIrrigationService
{
    private const decimal StopHysteresisPercent = 5m;
    private const int MaximumSensorAgeSeconds = 180;
    private const int SmartModeRainProbabilityLimit = 60;
    private readonly AppDbContext _db;
    private readonly IWeatherService _weather;
    private readonly SensorRealtimePublisher _publisher;
    private readonly ITelegramNotificationService _telegram;

    public IrrigationService(AppDbContext db, IWeatherService weather, SensorRealtimePublisher publisher, ITelegramNotificationService telegram)
    {
        _db = db;
        _weather = weather;
        _publisher = publisher;
        _telegram = telegram;
    }

    public Task<SensorDevice?> GetAsync(int deviceId, CancellationToken cancellationToken = default) =>
        _db.SensorDevices.AsNoTracking().FirstOrDefaultAsync(d => d.Id == deviceId, cancellationToken);

    public async Task<SensorDevice?> UpdateSettingsAsync(int deviceId, string mode, decimal soilThreshold, int maxRunSeconds, int cooldownSeconds, CancellationToken cancellationToken = default)
    {
        if (!IrrigationModes.IsValid(mode) || soilThreshold is < 0 or > 100 || maxRunSeconds is < 10 or > 1800 || cooldownSeconds is < 30 or > 86400)
            return null;

        var device = await TrackedDevice(deviceId, cancellationToken);
        if (device is null) return null;
        var wasRunning = device.PumpDesiredOn;
        var modeChanged = !string.Equals(device.IrrigationMode, mode, StringComparison.Ordinal);
        device.IrrigationMode = mode;
        device.SoilMoistureStartThresholdPercent = soilThreshold;
        device.PumpMaxRunSeconds = maxRunSeconds;
        device.PumpCooldownSeconds = cooldownSeconds;
        if (wasRunning && modeChanged)
            Stop(device, DateTime.UtcNow, "Mode changed; pump stopped for safety.");
        else
            device.PumpLastReason = "Irrigation settings updated.";
        await _db.SaveChangesAsync(cancellationToken);
        Publish(device);
        _ = _telegram.SendAsync(
            $"⛔ <b>SmartFarm DỪNG BƠM KHẨN CẤP</b>\n" +
            $"📡 Thiết bị: <b>{device.Name}</b> (<code>{device.DeviceCode}</code>)\n" +
            $"🕒 {DateTime.UtcNow.AddHours(7):dd/MM/yyyy HH:mm:ss} (GMT+7)");
        return device;
    }

    public async Task<(SensorDevice? Device, string? Error)> SetManualPumpAsync(int deviceId, bool on, CancellationToken cancellationToken = default)
    {
        var device = await TrackedDevice(deviceId, cancellationToken);
        if (device is null) return (null, "Device not found.");
        if (!device.IsActive) return (null, "Sensor device is inactive.");
        if (on && device.IrrigationMode != IrrigationModes.Manual) return (null, "Switch to Manual mode before starting the pump.");
        if (on && device.PumpEmergencyStopped) return (null, "Emergency stop is active.");
        if (on && (device.LastSeenAt is null || DateTime.UtcNow - device.LastSeenAt > TimeSpan.FromSeconds(MaximumSensorAgeSeconds)))
            return (null, "ESP32 has not reported recently; pump start is blocked for safety.");

        var now = DateTime.UtcNow;
        if (on && device.PumpNextAllowedAtUtc > now)
            return (null, $"Pump cooldown is active until {device.PumpNextAllowedAtUtc:O}.");

        if (on)
        {
            if (!device.PumpDesiredOn)
            {
                device.PumpDesiredOn = true;
                device.PumpStartedAtUtc = now;
                device.PumpStateChangedAtUtc = now;
                device.PumpLastReason = "Manual start from web app.";
            }
        }
        else
        {
            Stop(device, now, "Manual stop from web app.");
        }

        await _db.SaveChangesAsync(cancellationToken);
        Publish(device);
        return (device, null);
    }

    public async Task<SensorDevice?> EmergencyStopAsync(int deviceId, CancellationToken cancellationToken = default)
    {
        var device = await TrackedDevice(deviceId, cancellationToken);
        if (device is null) return null;
        device.PumpEmergencyStopped = true;
        Stop(device, DateTime.UtcNow, "Emergency stop activated from web app.");
        await _db.SaveChangesAsync(cancellationToken);
        Publish(device);
        _ = _telegram.SendAsync(
            $"⛔ <b>SmartFarm DỪNG BƠM KHẨN CẤP</b>\n" +
            $"📡 Thiết bị: <b>{device.Name}</b> (<code>{device.DeviceCode}</code>)\n" +
            $"🕒 {DateTime.UtcNow.AddHours(7):dd/MM/yyyy HH:mm:ss} (GMT+7)");
        return device;
    }

    public async Task<SensorDevice?> ResetEmergencyStopAsync(int deviceId, CancellationToken cancellationToken = default)
    {
        var device = await TrackedDevice(deviceId, cancellationToken);
        if (device is null) return null;
        device.PumpEmergencyStopped = false;
        device.PumpDesiredOn = false;
        device.PumpStartedAtUtc = null;
        device.PumpStateChangedAtUtc = DateTime.UtcNow;
        device.PumpLastReason = "Emergency stop reset; pump remains off.";
        await _db.SaveChangesAsync(cancellationToken);
        Publish(device);
        _ = _telegram.SendAsync(
            $"⛔ <b>SmartFarm DỪNG BƠM KHẨN CẤP</b>\n" +
            $"📡 Thiết bị: <b>{device.Name}</b> (<code>{device.DeviceCode}</code>)\n" +
            $"🕒 {DateTime.UtcNow.AddHours(7):dd/MM/yyyy HH:mm:ss} (GMT+7)");
        return device;
    }

    public async Task<SensorDevice?> GetSafePumpCommandAsync(int deviceId, CancellationToken cancellationToken = default)
    {
        var device = await TrackedDevice(deviceId, cancellationToken);
        if (device is null) return null;
        var now = DateTime.UtcNow;
        var telemetryStale = device.LastSeenAt is null || now - device.LastSeenAt > TimeSpan.FromSeconds(MaximumSensorAgeSeconds);
        var runtimeExpired = device.PumpDesiredOn && device.PumpStartedAtUtc.HasValue &&
            now - device.PumpStartedAtUtc.Value >= TimeSpan.FromSeconds(device.PumpMaxRunSeconds);
        if (device.PumpDesiredOn && (!device.IsActive || device.PumpEmergencyStopped || telemetryStale || runtimeExpired))
        {
            Stop(device, now, runtimeExpired
                ? "Maximum pump run time reached; command polling applied safety shutdown."
                : "Pump command cleared because the device is inactive, stopped, or telemetry is stale.");
            await _db.SaveChangesAsync(cancellationToken);
            Publish(device);
        }
        return device;
    }

    public async Task EvaluateReadingAsync(int deviceId, SensorReading reading, CancellationToken cancellationToken = default)
    {
        if (!reading.SoilMoisturePercent.HasValue) return;
        var device = await TrackedDevice(deviceId, cancellationToken);
        if (device is null || !device.IsActive || device.PumpEmergencyStopped || device.IrrigationMode == IrrigationModes.Manual) return;

        var now = DateTime.UtcNow;
        if (device.PumpDesiredOn)
        {
            if (reading.SoilMoisturePercent.Value >= Math.Min(100m, device.SoilMoistureStartThresholdPercent + StopHysteresisPercent))
            {
                Stop(device, now, "Soil moisture reached the stop threshold.");
                await _db.SaveChangesAsync(cancellationToken);
                Publish(device);
            }
            return;
        }

        if (reading.SoilMoisturePercent.Value >= device.SoilMoistureStartThresholdPercent ||
            device.PumpNextAllowedAtUtc > now || device.LastSeenAt is null ||
            now - device.LastSeenAt > TimeSpan.FromSeconds(MaximumSensorAgeSeconds)) return;

        if (device.IrrigationMode == IrrigationModes.Smart && !await WeatherAllowsWatering(device, cancellationToken))
        {
            device.PumpLastReason = "Smart mode skipped irrigation because rain is likely or forecast data is unavailable.";
            await _db.SaveChangesAsync(cancellationToken);
            Publish(device);
            return;
        }

        device.PumpDesiredOn = true;
        device.PumpStartedAtUtc = now;
        device.PumpStateChangedAtUtc = now;
        device.PumpLastReason = device.IrrigationMode == IrrigationModes.Smart
            ? "Smart mode started irrigation: soil is dry and near-term rain probability is below the limit."
            : "Automatic mode started irrigation because soil moisture is below the threshold.";
        await _db.SaveChangesAsync(cancellationToken);
        Publish(device);
    }

    public async Task EnforceRuntimeLimitsAsync(CancellationToken cancellationToken)
    {
        var running = await _db.SensorDevices
            .Include(d => d.Field)
            .Where(d => d.PumpDesiredOn && d.PumpStartedAtUtc.HasValue)
            .ToListAsync(cancellationToken);
        var now = DateTime.UtcNow;
        var changed = false;
        foreach (var device in running)
        {
            if (now - device.PumpStartedAtUtc!.Value < TimeSpan.FromSeconds(device.PumpMaxRunSeconds)) continue;
            Stop(device, now, "Maximum pump run time reached; safety shutdown applied.");
            changed = true;
            Publish(device);
        }
        if (changed) await _db.SaveChangesAsync(cancellationToken);
    }

    private async Task<bool> WeatherAllowsWatering(SensorDevice device, CancellationToken cancellationToken)
    {
        var farm = await _db.Farms.AsNoTracking()
            .Where(f => f.Fields.Any(field => field.Id == device.FieldId))
            .Select(f => new { f.Id, f.Name, f.Location, f.Address, f.Latitude, f.Longitude })
            .FirstOrDefaultAsync(cancellationToken);
        if (farm?.Latitude is null || farm.Longitude is null) return false;
        try
        {
            var weather = await _weather.GetFarmWeatherAsync(farm.Id, farm.Name,
                string.IsNullOrWhiteSpace(farm.Address) ? farm.Location : farm.Address,
                farm.Latitude.Value, farm.Longitude.Value, cancellationToken);
            if (weather is null) return false;
            var nextDayRain = weather.Forecast.FirstOrDefault()?.RainProbabilityPercent ?? 100;
            return Math.Max(weather.Current.RainProbabilityPercent, nextDayRain) < SmartModeRainProbabilityLimit;
        }
        catch (HttpRequestException) { return false; }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested) { return false; }
    }

    private Task<SensorDevice?> TrackedDevice(int id, CancellationToken cancellationToken) =>
        _db.SensorDevices.Include(d => d.Field).FirstOrDefaultAsync(d => d.Id == id, cancellationToken);

    private static void Stop(SensorDevice device, DateTime now, string reason)
    {
        if (device.PumpDesiredOn)
        {
            device.PumpDesiredOn = false;
            device.PumpStartedAtUtc = null;
            device.PumpNextAllowedAtUtc = now.AddSeconds(device.PumpCooldownSeconds);
        }
        device.PumpStateChangedAtUtc = now;
        device.PumpLastReason = reason;
    }

    private void Publish(SensorDevice device) => _publisher.QueuePumpState(device);
}
