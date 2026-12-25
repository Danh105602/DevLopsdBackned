using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using WebApplication1.Controllers;
using WebApplication1.Data;
using WebApplication1.DTOs.Weather;
using WebApplication1.Models;
using WebApplication1.Services;
using Xunit;

namespace SmartFarm.Tests;

public sealed class PestProtectionTests
{
    private sealed class StubWeather : IWeatherService
    {
        public Task<List<LocationSuggestionDto>> SearchLocationsAsync(string query, CancellationToken ct) => Task.FromResult(new List<LocationSuggestionDto>());
        public Task<ReverseLocationDto?> ReverseGeocodeAsync(double lat, double lon, CancellationToken ct) => Task.FromResult<ReverseLocationDto?>(null);
        public Task<string?> ValidateFarmLocationAsync(string query, CancellationToken ct) => Task.FromResult<string?>(null);
        public Task<WeatherResponseDto?> GetFarmWeatherAsync(int farmId, string farmName, string location, double lat, double lon, CancellationToken ct) =>
            Task.FromResult<WeatherResponseDto?>(null);
    }

    [Fact]
    public void EvaluateRisk_FlagsFungalAndRootRotRisk_UnderHighHumidityRainAndWetSoil()
    {
        var eval = PestRiskForecastService.EvaluateRisk(new PestRiskSignals(
            CropName: "Lúa ST25",
            AvgTempC: 25.0,
            AvgAirHumidity: 88.0,
            AvgSoilMoisture: 84.0,
            MaxRainProbNext3Days: 80,
            ActiveOpenIncidents: 0,
            ActiveCriticalIncidents: 0,
            PastFieldIncidents: 2,
            DaysSincePlanting: 35,
            CropGrowthDays: 105));

        Assert.True(eval.RiskScore >= 75);
        Assert.Equal("Critical", eval.RiskLevel);
        Assert.Contains(eval.TopThreats, t => t.Contains("nấm bệnh", StringComparison.OrdinalIgnoreCase));
        Assert.Contains(eval.TopThreats, t => t.Contains("thối rễ", StringComparison.OrdinalIgnoreCase));
        Assert.NotEmpty(eval.ActionChecklist);
    }

    [Fact]
    public void EvaluateRisk_FlagsSuckingPests_UnderHotDryWeather()
    {
        var eval = PestRiskForecastService.EvaluateRisk(new PestRiskSignals(
            CropName: "Ớt",
            AvgTempC: 35.0,
            AvgAirHumidity: 48.0,
            AvgSoilMoisture: 45.0,
            MaxRainProbNext3Days: 10,
            ActiveOpenIncidents: 0,
            ActiveCriticalIncidents: 0,
            PastFieldIncidents: 0,
            DaysSincePlanting: 40,
            CropGrowthDays: 90));

        Assert.Equal("Medium", eval.RiskLevel);
        Assert.Contains(eval.TopThreats, t => t.Contains("Bọ trĩ", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void DetectResistanceWarning_TriggersOnConsecutiveSameActiveIngredient_AndClearsOnRotation()
    {
        var consecutive = new List<PestTreatment>
        {
            new() { Id = 1, TreatmentDate = new DateTime(2026, 5, 1), ActiveIngredient = "Abamectin" },
            new() { Id = 2, TreatmentDate = new DateTime(2026, 5, 8), ActiveIngredient = "abamectin " }
        };

        var warning = PestIncidentController.DetectResistanceWarning(consecutive);
        Assert.NotNull(warning);
        Assert.Contains("kháng thuốc", warning, StringComparison.OrdinalIgnoreCase);

        consecutive.Add(new PestTreatment { Id = 3, TreatmentDate = new DateTime(2026, 5, 15), ActiveIngredient = "Spinetoram" });
        var rotatedWarning = PestIncidentController.DetectResistanceWarning(consecutive);
        Assert.Null(rotatedWarning);
    }

    [Fact]
    public void IpmLibrary_Provides12ActionableProtocols_AndFiltersByCropOrCategory()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"smartfarm-ipm-{Guid.NewGuid():N}")
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        using var db = new AppDbContext(options, new HttpContextAccessor());
        var service = new PestRiskForecastService(db, new StubWeather());

        var all = service.GetIpmLibrary(null, null);
        Assert.Equal(12, all.Count);
        Assert.All(all, item => Assert.True(item.IpmSteps.Length >= 4));

        var rice = service.GetIpmLibrary("Lúa", null);
        Assert.Contains(rice, x => x.Name.Contains("Đạo ôn", StringComparison.OrdinalIgnoreCase));
        Assert.Contains(rice, x => x.Name.Contains("Rầy nâu", StringComparison.OrdinalIgnoreCase));

        var noAccents = service.GetIpmLibrary("dao on", null);
        Assert.Single(noAccents);
        Assert.Contains("Đạo ôn", noAccents[0].Name);
    }
}
