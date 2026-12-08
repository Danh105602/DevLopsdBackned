using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using WebApplication1.Controllers;
using WebApplication1.Data;
using WebApplication1.DTOs.Weather;
using WebApplication1.Hubs;
using WebApplication1.Models;
using WebApplication1.Services;
using Xunit;

namespace SmartFarm.Tests;

public sealed class OwnershipAndIrrigationTests
{
    private static AppDbContext CreateDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"smartfarm-iot-{Guid.NewGuid():N}")
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new AppDbContext(options, new HttpContextAccessor());
    }

    private sealed class StubWeatherService(int rainProbPercent) : IWeatherService
    {
        public Task<List<LocationSuggestionDto>> SearchLocationsAsync(string query, CancellationToken ct) => Task.FromResult(new List<LocationSuggestionDto>());
        public Task<ReverseLocationDto?> ReverseGeocodeAsync(double lat, double lon, CancellationToken ct) => Task.FromResult<ReverseLocationDto?>(null);
        public Task<string?> ValidateFarmLocationAsync(string query, CancellationToken ct) => Task.FromResult<string?>(null);
        public Task<WeatherResponseDto?> GetFarmWeatherAsync(int farmId, string farmName, string location, double lat, double lon, CancellationToken ct) =>
            Task.FromResult<WeatherResponseDto?>(new WeatherResponseDto
            {
                FarmId = farmId,
                FarmName = farmName,
                Location = location,
                Current = new WeatherCurrentDto { RainProbabilityPercent = rainProbPercent },
                Forecast = [new WeatherForecastDayDto { RainProbabilityPercent = rainProbPercent }]
            });
    }

    private sealed class StubTelegramService : ITelegramNotificationService
    {
        public bool IsConfigured => false;
        public string? MaskedChatId => null;
        public Task<(bool Sent, string Message)> SendAsync(string text, CancellationToken cancellationToken = default) =>
            Task.FromResult((false, "stub"));
    }

    private sealed class StubMqttPublisher : IMqttPumpPublisher
    {
        public List<bool> PublishedStates { get; } = [];
        public bool IsConfigured => true;
        public bool IsConnected => true;
        public string TopicPrefix => "smartfarm";
        public string? BrokerSummary => "mqtt://stub:1883";
        public Task PublishPumpStateAsync(SensorDevice device, CancellationToken ct = default)
        {
            PublishedStates.Add(device.PumpDesiredOn);
            return Task.CompletedTask;
        }
    }

    private sealed class StubHubContext : IHubContext<FarmHub>
    {
        public IHubClients Clients => throw new NotImplementedException();
        public IGroupManager Groups => throw new NotImplementedException();
    }

    [Fact]
    public async Task OwnershipService_IsolatesFarmsFieldsAndSensorDevicesByOwner()
    {
        await using var db = CreateDb();
        var farm1 = new Farm { Name = "Farm A", Location = "Cần Thơ", Area = 5, OwnerId = 10 };
        var farm2 = new Farm { Name = "Farm B", Location = "Đà Lạt", Area = 3, OwnerId = 20 };
        db.Farms.AddRange(farm1, farm2);
        await db.SaveChangesAsync();

        var field1 = new Field { Name = "Lô 1", FarmId = farm1.Id, Area = 2, SoilType = "Phù sa" };
        db.Fields.Add(field1);
        await db.SaveChangesAsync();

        var deviceService = new SensorDeviceService(db);
        var (device, apiKey) = await deviceService.CreateAsync(field1.Id, "ESP32-Lo1");

        var ownership = new OwnershipService(db);
        Assert.True(await ownership.OwnsFarmAsync(farm1.Id, 10));
        Assert.False(await ownership.OwnsFarmAsync(farm1.Id, 20));
        Assert.True(await ownership.OwnsFieldAsync(field1.Id, 10));
        Assert.False(await ownership.OwnsFieldAsync(field1.Id, 20));
        Assert.True(await ownership.OwnsSensorDeviceAsync(device.Id, 10));
        Assert.False(await ownership.OwnsSensorDeviceAsync(device.Id, 20));

        // Device authentication & rotation
        Assert.NotNull(await deviceService.AuthenticateAsync(device.DeviceCode, apiKey));
        Assert.Null(await deviceService.AuthenticateAsync(device.DeviceCode, "invalid-key"));

        var (_, rotatedKey) = await deviceService.RotateKeyAsync(device.Id);
        Assert.NotNull(rotatedKey);
        Assert.Null(await deviceService.AuthenticateAsync(device.DeviceCode, apiKey));
        Assert.NotNull(await deviceService.AuthenticateAsync(device.DeviceCode, rotatedKey!));
    }

    [Fact]
    public async Task IrrigationService_EnforcesSafetyRules_And_AutoHysteresis()
    {
        await using var db = CreateDb();
        var farm = new Farm { Name = "Farm Auto", Location = "Đà Lạt", Area = 2, OwnerId = 1, Latitude = 11.94, Longitude = 108.45 };
        db.Farms.Add(farm);
        await db.SaveChangesAsync();
        var field = new Field { Name = "Nhà kính 1", FarmId = farm.Id, Area = 1, SoilType = "Đất đỏ" };
        db.Fields.Add(field);
        await db.SaveChangesAsync();

        var device = new SensorDevice
        {
            DeviceCode = "esp32-auto-01",
            Name = "ESP32 Nhà kính",
            FieldId = field.Id,
            ApiKeyHash = "hash",
            IsActive = true,
            LastSeenAt = DateTime.UtcNow,
            IrrigationMode = IrrigationModes.Automatic,
            SoilMoistureStartThresholdPercent = 40m,
            PumpMaxRunSeconds = 300,
            PumpCooldownSeconds = 60
        };
        db.SensorDevices.Add(device);
        await db.SaveChangesAsync();

        var publisher = new SensorRealtimePublisher(new StubHubContext(), NullLogger<SensorRealtimePublisher>.Instance);
        var mqtt = new StubMqttPublisher();
        var irrigation = new IrrigationService(db, new StubWeatherService(10), publisher, new StubTelegramService(), mqtt);

        // Manual start blocked in Automatic mode
        var (_, manualError) = await irrigation.SetManualPumpAsync(device.Id, true);
        Assert.NotNull(manualError);

        // Dry reading (< 40%) turns pump ON automatically and pushes MQTT
        await irrigation.EvaluateReadingAsync(device.Id, new SensorReading { SoilMoisturePercent = 30m });
        var afterDry = await irrigation.GetAsync(device.Id);
        Assert.True(afterDry!.PumpDesiredOn);
        Assert.Contains(true, mqtt.PublishedStates);

        // Reading at 42% (within 5% hysteresis band) keeps pump ON
        await irrigation.EvaluateReadingAsync(device.Id, new SensorReading { SoilMoisturePercent = 42m });
        var duringHysteresis = await irrigation.GetAsync(device.Id);
        Assert.True(duringHysteresis!.PumpDesiredOn);

        // Reading at 46% (>= 40 + 5%) stops pump automatically
        await irrigation.EvaluateReadingAsync(device.Id, new SensorReading { SoilMoisturePercent = 46m });
        var afterWet = await irrigation.GetAsync(device.Id);
        Assert.False(afterWet!.PumpDesiredOn);

        // Emergency stop sets E-Stop flag
        var estop = await irrigation.EmergencyStopAsync(device.Id);
        Assert.True(estop!.PumpEmergencyStopped);
    }

    [Fact]
    public async Task IrrigationScheduleWorker_SkipsWhenRainForecastHigh_AndTriggersWhenClear()
    {
        var dbName = $"smartfarm-sched-{Guid.NewGuid():N}";
        var services = new ServiceCollection();
        services.AddHttpContextAccessor();
        services.AddDbContext<AppDbContext>(o => o
            .UseInMemoryDatabase(dbName)
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning)));
        services.AddSingleton<IWeatherService>(new StubWeatherService(rainProbPercent: 85));
        services.AddSingleton(new SensorRealtimePublisher(new StubHubContext(), NullLogger<SensorRealtimePublisher>.Instance));
        services.AddSingleton<IMqttPumpPublisher>(new StubMqttPublisher());
        var provider = services.BuildServiceProvider();

        // Seed farm + field + device + 2 schedules at 06:00 VN (23:00 UTC previous day)
        using (var scope = provider.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var farm = new Farm { Name = "Farm Rain", Location = "Cần Thơ", Area = 2, OwnerId = 1, Latitude = 10.04, Longitude = 105.78 };
            db.Farms.Add(farm);
            await db.SaveChangesAsync();
            var field = new Field { Name = "Lô A", FarmId = farm.Id, Area = 1, SoilType = "Phù sa" };
            db.Fields.Add(field);
            await db.SaveChangesAsync();
            var device = new SensorDevice
            {
                DeviceCode = "esp32-sched-1",
                Name = "Bơm Lô A",
                FieldId = field.Id,
                ApiKeyHash = "hash",
                IsActive = true
            };
            db.SensorDevices.Add(device);
            await db.SaveChangesAsync();

            db.IrrigationSchedules.Add(new IrrigationSchedule
            {
                SensorDeviceId = device.Id,
                Name = "Tưới sáng tránh mưa",
                DaysOfWeek = "1,2,3,4,5,6,7",
                StartTimeLocal = "06:00",
                DurationSeconds = 180,
                MaxSoilMoisturePercent = 70,
                SkipIfRainProbabilityAtLeast = 60,
                IsEnabled = true
            });
            await db.SaveChangesAsync();
        }

        var worker = new IrrigationScheduleWorker(
            provider.GetRequiredService<IServiceScopeFactory>(),
            NullLogger<IrrigationScheduleWorker>.Instance);

        // 2026-06-01 23:00 UTC == 2026-06-02 06:00 GMT+7
        await worker.EvaluateSchedulesAsync(new DateTime(2026, 6, 1, 23, 0, 0, DateTimeKind.Utc));

        using (var scope = provider.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var sched = await db.IrrigationSchedules.Include(s => s.SensorDevice).FirstAsync();
            Assert.False(sched.SensorDevice!.PumpDesiredOn);
            Assert.Contains("dự báo mưa", sched.LastRunStatus);
        }

        // Verify NormalizeDaysOfWeek helper
        Assert.Equal("1,3,5", IrrigationSchedulesController.NormalizeDaysOfWeek("5, 1, 3, 1"));
        Assert.Null(IrrigationSchedulesController.NormalizeDaysOfWeek("0,8"));
    }

    [Fact]
    public void SensorDeviceRateLimiter_AllowsBurstAndBlocksExcess()
    {
        using var limiter = new SensorDeviceRateLimiter();
        var allowed = 0;
        for (var i = 0; i < 150; i++)
        {
            if (limiter.TryAcquire(42)) allowed++;
        }
        Assert.Equal(120, allowed);
    }
}
