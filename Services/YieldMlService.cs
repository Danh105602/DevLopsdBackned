using Microsoft.ML;
using Microsoft.ML.Data;
using WebApplication1.DTOs.YieldPredictions;

namespace WebApplication1.Services;

public sealed record YieldMlPredictionResult(
    decimal YieldKgPerHectare,
    string Method,
    bool IsMachineLearningModel,
    string ReadinessMessage);

public sealed record YieldMlEvaluationResult(
    string Method,
    int SeasonCount,
    decimal? MaeKgPerHectare,
    decimal? RmseKgPerHectare,
    decimal? RSquared,
    string StatusMessage);

public interface IYieldMlService
{
    int MinimumBaselineSeasons { get; }
    int MinimumMlSeasons { get; }
    YieldMlPredictionResult? PredictYieldPerHectare(YieldFeaturePreviewDto target, IReadOnlyList<HistoricalYieldDto> history);
    YieldMlEvaluationResult Evaluate(IReadOnlyList<HistoricalYieldDto> history);
}

public sealed class YieldMlService : IYieldMlService
{
    public int MinimumBaselineSeasons => 3;
    public int MinimumMlSeasons => 4;

    private sealed class YieldTrainingRow
    {
        public float AreaHectares { get; set; }
        public float GrowthDays { get; set; }
        public float CompletedCareCount { get; set; }
        public float PestIncidentCount { get; set; }
        public float AvgTemperatureC { get; set; }
        public float AvgAirHumidityPercent { get; set; }
        public float AvgSoilMoisturePercent { get; set; }
        public float AvgLightLux { get; set; }
        public float PlantingMonth { get; set; }

        [ColumnName("Label")]
        public float YieldKgPerHectare { get; set; }
    }

    private sealed class YieldRegressionOutput
    {
        [ColumnName("Score")]
        public float Score { get; set; }
    }

    public YieldMlPredictionResult? PredictYieldPerHectare(
        YieldFeaturePreviewDto target,
        IReadOnlyList<HistoricalYieldDto> history)
    {
        if (history.Count < MinimumBaselineSeasons)
            return null;

        var meanBaseline = decimal.Round(history.Average(x => x.YieldKgPerHectare), 2);
        var hasVariance = HasLabelVariance(history);

        if (history.Count < MinimumMlSeasons || !hasVariance)
        {
            var reason = history.Count < MinimumMlSeasons
                ? $"Đang dùng HistoricalMeanBaseline ({history.Count} vụ). Cần tối thiểu {MinimumMlSeasons} vụ thu hoạch lịch sử để tự động huấn luyện mô hình ML.NET SdcaRegression."
                : "Dữ liệu lịch sử có năng suất đồng nhất nên đang dùng HistoricalMeanBaseline.";
            return new YieldMlPredictionResult(meanBaseline, "HistoricalMeanBaseline", false, reason);
        }

        try
        {
            var defaults = ComputeFeatureDefaults(history);
            var rows = history.Select(h => ToTrainingRow(h, defaults)).ToList();
            var mlContext = new MLContext(seed: 42);
            var model = TrainSdcaModel(mlContext, rows);

            var engine = mlContext.Model.CreatePredictionEngine<YieldTrainingRow, YieldRegressionOutput>(model);
            var input = new YieldTrainingRow
            {
                AreaHectares = (float)target.AreaHectares,
                GrowthDays = target.GrowthDays,
                CompletedCareCount = target.CompletedCareCount,
                PestIncidentCount = target.PestIncidentCount,
                AvgTemperatureC = (float)(target.AverageTemperatureC ?? defaults.TemperatureC),
                AvgAirHumidityPercent = (float)(target.AverageAirHumidityPercent ?? defaults.AirHumidity),
                AvgSoilMoisturePercent = (float)(target.AverageSoilMoisturePercent ?? defaults.SoilMoisture),
                AvgLightLux = (float)(target.AverageLightLux ?? defaults.LightLux),
                PlantingMonth = target.PlantingDate.Month
            };

            var score = engine.Predict(input).Score;
            if (float.IsNaN(score) || float.IsInfinity(score) || score <= 0f)
            {
                return new YieldMlPredictionResult(
                    meanBaseline,
                    "HistoricalMeanBaseline",
                    false,
                    "ML.NET trả về giá trị ngoài miền an toàn nên hệ thống tự động fallback về HistoricalMeanBaseline.");
            }

            // Clamp extreme extrapolations to within [0.25x min, 2.5x max] of observed historical yields
            var minObserved = (float)history.Min(x => x.YieldKgPerHectare) * 0.25f;
            var maxObserved = (float)history.Max(x => x.YieldKgPerHectare) * 2.5f;
            var safeScore = Math.Clamp(score, Math.Max(1f, minObserved), Math.Max(minObserved + 1f, maxObserved));

            return new YieldMlPredictionResult(
                decimal.Round((decimal)safeScore, 2),
                "ML.NET SdcaRegression",
                true,
                $"Dự báo bằng mô hình hồi quy ML.NET SdcaRegression huấn luyện trên {history.Count} vụ thu hoạch thực tế (diện tích, số ngày sinh trưởng, chăm sóc, sâu bệnh, cảm biến IoT).");
        }
        catch
        {
            return new YieldMlPredictionResult(
                meanBaseline,
                "HistoricalMeanBaseline",
                false,
                "Không thể hội tụ ML.NET trên tập mẫu hiện tại; hệ thống fallback về HistoricalMeanBaseline.");
        }
    }

    public YieldMlEvaluationResult Evaluate(IReadOnlyList<HistoricalYieldDto> history)
    {
        if (history.Count < MinimumBaselineSeasons)
        {
            return new YieldMlEvaluationResult(
                "HistoricalMeanBaseline · leave-one-season-out",
                history.Count,
                null,
                null,
                null,
                $"Cần tối thiểu {MinimumBaselineSeasons} vụ thu hoạch để đánh giá Baseline và {MinimumMlSeasons} vụ để đánh giá ML.NET SdcaRegression (hiện có {history.Count}).");
        }

        var canUseMl = history.Count >= MinimumMlSeasons && HasLabelVariance(history);
        var actuals = history.Select(x => (double)x.YieldKgPerHectare).ToArray();
        var errors = new double[history.Count];
        var usedMl = false;

        if (canUseMl)
        {
            try
            {
                var mlContext = new MLContext(seed: 42);
                for (var i = 0; i < history.Count; i++)
                {
                    var trainSet = history.Where((_, idx) => idx != i).ToList();
                    var defaults = ComputeFeatureDefaults(trainSet);
                    var trainRows = trainSet.Select(h => ToTrainingRow(h, defaults)).ToList();
                    double predicted;

                    if (HasLabelVariance(trainSet))
                    {
                        var model = TrainSdcaModel(mlContext, trainRows);
                        var engine = mlContext.Model.CreatePredictionEngine<YieldTrainingRow, YieldRegressionOutput>(model);
                        var score = engine.Predict(ToTrainingRow(history[i], defaults)).Score;
                        predicted = (float.IsNaN(score) || float.IsInfinity(score) || score <= 0f)
                            ? (double)trainSet.Average(x => x.YieldKgPerHectare)
                            : score;
                    }
                    else
                    {
                        predicted = (double)trainSet.Average(x => x.YieldKgPerHectare);
                    }

                    errors[i] = actuals[i] - predicted;
                }
                usedMl = true;
            }
            catch
            {
                usedMl = false;
            }
        }

        if (!usedMl)
        {
            for (var i = 0; i < actuals.Length; i++)
            {
                var trainMean = actuals.Where((_, idx) => idx != i).Average();
                errors[i] = actuals[i] - trainMean;
            }
        }

        var actualMean = actuals.Average();
        var mae = errors.Average(Math.Abs);
        var rmse = Math.Sqrt(errors.Average(x => x * x));
        var residualSum = errors.Sum(x => x * x);
        var totalSum = actuals.Sum(x => (x - actualMean) * (x - actualMean));
        var rSquared = totalSum > 0 ? (decimal?)(1d - residualSum / totalSum) : null;

        var method = usedMl
            ? "ML.NET SdcaRegression · leave-one-season-out"
            : "HistoricalMeanBaseline · leave-one-season-out";
        var message = usedMl
            ? $"Đánh giá chéo Leave-One-Season-Out trên mô hình ML.NET SdcaRegression ({history.Count} vụ lịch sử)."
            : $"Đánh giá trên HistoricalMeanBaseline ({history.Count} vụ). Thêm đủ {MinimumMlSeasons} vụ có biến thiên năng suất để kích hoạt ML.NET.";

        return new YieldMlEvaluationResult(
            method,
            history.Count,
            decimal.Round((decimal)mae, 2),
            decimal.Round((decimal)rmse, 2),
            rSquared.HasValue ? decimal.Round(rSquared.Value, 4) : null,
            message);
    }

    private static ITransformer TrainSdcaModel(MLContext mlContext, List<YieldTrainingRow> rows)
    {
        var dataView = mlContext.Data.LoadFromEnumerable(rows);
        var pipeline = mlContext.Transforms.Concatenate(
                "Features",
                nameof(YieldTrainingRow.AreaHectares),
                nameof(YieldTrainingRow.GrowthDays),
                nameof(YieldTrainingRow.CompletedCareCount),
                nameof(YieldTrainingRow.PestIncidentCount),
                nameof(YieldTrainingRow.AvgTemperatureC),
                nameof(YieldTrainingRow.AvgAirHumidityPercent),
                nameof(YieldTrainingRow.AvgSoilMoisturePercent),
                nameof(YieldTrainingRow.AvgLightLux),
                nameof(YieldTrainingRow.PlantingMonth))
            .Append(mlContext.Transforms.NormalizeMinMax("Features"))
            .Append(mlContext.Regression.Trainers.Sdca(
                labelColumnName: "Label",
                featureColumnName: "Features",
                maximumNumberOfIterations: 200));
        return pipeline.Fit(dataView);
    }

    private static bool HasLabelVariance(IReadOnlyList<HistoricalYieldDto> history)
    {
        if (history.Count < 2) return false;
        var first = history[0].YieldKgPerHectare;
        return history.Any(x => x.YieldKgPerHectare != first);
    }

    private static (decimal TemperatureC, decimal AirHumidity, decimal SoilMoisture, decimal LightLux) ComputeFeatureDefaults(
        IReadOnlyList<HistoricalYieldDto> history)
    {
        decimal AvgOr(IEnumerable<decimal?> values, decimal fallback)
        {
            var valid = values.Where(x => x.HasValue).Select(x => x!.Value).ToList();
            return valid.Count > 0 ? valid.Average() : fallback;
        }

        return (
            AvgOr(history.Select(x => x.AverageTemperatureC), 28m),
            AvgOr(history.Select(x => x.AverageAirHumidityPercent), 70m),
            AvgOr(history.Select(x => x.AverageSoilMoisturePercent), 55m),
            AvgOr(history.Select(x => x.AverageLightLux), 12000m));
    }

    private static YieldTrainingRow ToTrainingRow(
        HistoricalYieldDto item,
        (decimal TemperatureC, decimal AirHumidity, decimal SoilMoisture, decimal LightLux) defaults) => new()
    {
        AreaHectares = (float)item.AreaHectares,
        GrowthDays = item.GrowthDays,
        CompletedCareCount = item.CompletedCareCount,
        PestIncidentCount = item.PestIncidentCount,
        AvgTemperatureC = (float)(item.AverageTemperatureC ?? defaults.TemperatureC),
        AvgAirHumidityPercent = (float)(item.AverageAirHumidityPercent ?? defaults.AirHumidity),
        AvgSoilMoisturePercent = (float)(item.AverageSoilMoisturePercent ?? defaults.SoilMoisture),
        AvgLightLux = (float)(item.AverageLightLux ?? defaults.LightLux),
        PlantingMonth = item.PlantingDate.Month,
        YieldKgPerHectare = (float)item.YieldKgPerHectare
    };
}
