using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using WebApplication1.DTOs.YieldPredictions;
using WebApplication1.Services;
using Xunit;

namespace SmartFarm.Tests;

public sealed class YieldMlAndMqttTests
{
    private static YieldFeaturePreviewDto CreateTargetPreview(IReadOnlyList<HistoricalYieldDto> history) =>
        new(
            PlantingId: 99,
            FarmId: 1,
            CropId: 1,
            CropName: "Lúa ST25",
            CropCategory: "Lương thực",
            SoilType: "Phù sa",
            GrowthDays: 105,
            AreaHectares: 2.0m,
            PlantingDate: new DateTime(2026, 5, 1),
            CompletedCareCount: 12,
            PlannedCareCount: 14,
            PestIncidentCount: 1,
            AverageTemperatureC: 28.5m,
            AverageAirHumidityPercent: 72m,
            AverageSoilMoisturePercent: 60m,
            AverageLightLux: 15000m,
            HistoricalRainfallMm: null,
            HistoricalSeasonCount: history.Count,
            HistoricalYields: history,
            ModelReady: history.Count >= 3,
            StatusMessage: string.Empty);

    private static List<HistoricalYieldDto> BuildSyntheticSeasons(int count)
    {
        var list = new List<HistoricalYieldDto>();
        for (var i = 0; i < count; i++)
        {
            var care = 8 + i * 2;
            var pests = i % 3;
            var soil = 48m + i * 4m;
            var yieldPerHa = 5200m + care * 120m - pests * 260m + soil * 15m;
            list.Add(new HistoricalYieldDto(
                PlantingId: i + 1,
                PlantingDate: new DateTime(2024, (i % 12) + 1, 1),
                LastHarvestDate: new DateTime(2024, (i % 12) + 1, 1).AddDays(100),
                CropName: "Lúa ST25",
                CropCategory: "Lương thực",
                SoilType: "Phù sa",
                GrowthDays: 100 + i * 2,
                AreaHectares: 1.5m + i * 0.25m,
                HarvestedQuantityKg: yieldPerHa * (1.5m + i * 0.25m),
                YieldKgPerHectare: yieldPerHa,
                CompletedCareCount: care,
                IrrigationCount: 6 + i,
                FertilizerCount: 2 + (i % 2),
                PestIncidentCount: pests,
                AverageTemperatureC: 27m + i * 0.5m,
                AverageAirHumidityPercent: 70m + i,
                AverageSoilMoisturePercent: soil,
                AverageLightLux: 14000m + i * 500m,
                HistoricalRainfallMm: null));
        }
        return list;
    }

    [Fact]
    public void YieldMlService_ReturnsNull_WhenFewerThan3Seasons()
    {
        var ml = new YieldMlService();
        var history = BuildSyntheticSeasons(2);
        var result = ml.PredictYieldPerHectare(CreateTargetPreview(history), history);
        Assert.Null(result);
    }

    [Fact]
    public void YieldMlService_UsesBaseline_WhenExactly3Seasons()
    {
        var ml = new YieldMlService();
        var history = BuildSyntheticSeasons(3);
        var result = ml.PredictYieldPerHectare(CreateTargetPreview(history), history);

        Assert.NotNull(result);
        Assert.False(result!.IsMachineLearningModel);
        Assert.Equal("HistoricalMeanBaseline", result.Method);
        Assert.Equal(decimal.Round(history.Average(x => x.YieldKgPerHectare), 2), result.YieldKgPerHectare);
    }

    [Fact]
    public void YieldMlService_TrainsSdcaRegression_WhenAtLeast4SeasonsWithVariance()
    {
        var ml = new YieldMlService();
        var history = BuildSyntheticSeasons(6);
        var result = ml.PredictYieldPerHectare(CreateTargetPreview(history), history);

        Assert.NotNull(result);
        Assert.True(result!.IsMachineLearningModel);
        Assert.Equal("ML.NET SdcaRegression", result.Method);
        Assert.True(result.YieldKgPerHectare > 2000m && result.YieldKgPerHectare < 20000m);

        var eval = ml.Evaluate(history);
        Assert.Equal(6, eval.SeasonCount);
        Assert.Contains("ML.NET SdcaRegression", eval.Method);
        Assert.NotNull(eval.MaeKgPerHectare);
        Assert.NotNull(eval.RmseKgPerHectare);
    }

    [Fact]
    public void MqttIoTWorker_StaysDormant_WhenHostNotConfigured()
    {
        var services = new ServiceCollection().BuildServiceProvider();
        using var limiter = new SensorDeviceRateLimiter();
        var worker = new MqttIoTWorker(
            services.GetRequiredService<IServiceScopeFactory>(),
            limiter,
            Options.Create(new MqttOptions { Host = null }),
            NullLogger<MqttIoTWorker>.Instance);

        Assert.False(worker.IsConfigured);
        Assert.False(worker.IsConnected);
        Assert.Null(worker.BrokerSummary);
        Assert.Equal("smartfarm", worker.TopicPrefix);
    }
}
