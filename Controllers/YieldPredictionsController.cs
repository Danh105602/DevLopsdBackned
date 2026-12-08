using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WebApplication1.Authorization;
using WebApplication1.Data;
using WebApplication1.DTOs.YieldPredictions;
using WebApplication1.Models;
using WebApplication1.Services;

namespace WebApplication1.Controllers;

[ApiController]
[Route("api/yield-predictions")]
[Authorize(Policy = Permissions.YieldPredictionRead)]
public sealed class YieldPredictionsController : ControllerBase
{
    private const int MinimumTrainingSeasons = 3;
    private readonly AppDbContext _db;
    private readonly IOwnershipService _ownership;
    private readonly IYieldMlService _ml;

    public YieldPredictionsController(AppDbContext db, IOwnershipService ownership, IYieldMlService ml)
    {
        _db = db;
        _ownership = ownership;
        _ml = ml;
    }

    [HttpGet]
    public async Task<IActionResult> GetHistory([FromQuery] int? farmId)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var query = _db.YieldPredictions.AsNoTracking().Include(x => x.Planting).ThenInclude(x => x!.Crop).AsQueryable();
        if (!User.IsInRole("Admin")) query = query.Where(x => x.Farm!.OwnerId == userId);
        if (farmId.HasValue) query = query.Where(x => x.FarmId == farmId);
        var rows = await query.OrderByDescending(x => x.GeneratedAtUtc).Take(100).ToListAsync();
        return Ok(rows.Select(Map));
    }

    [HttpGet("training-data")]
    public async Task<IActionResult> TrainingData([FromQuery] int farmId)
    {
        if (!await CanAccessFarmAsync(farmId)) return Forbid();
        return Ok(await GetHistoricalYields(farmId, cropId: null));
    }

    [HttpGet("evaluation")]
    public async Task<IActionResult> EvaluateBaseline([FromQuery] int farmId, [FromQuery] int? cropId)
    {
        if (!await CanAccessFarmAsync(farmId)) return Forbid();
        var history = await GetHistoricalYields(farmId, cropId);
        var eval = _ml.Evaluate(history);
        return Ok(new YieldModelEvaluationDto(
            eval.Method,
            eval.SeasonCount,
            eval.MaeKgPerHectare,
            eval.RmseKgPerHectare,
            eval.RSquared,
            eval.StatusMessage));
    }

    [HttpGet("features/{plantingId:int}")]
    public async Task<IActionResult> PreviewFeatures(int plantingId)
    {
        var preview = await BuildFeaturePreview(plantingId);
        return preview is null ? NotFound() : Ok(preview);
    }

    [HttpPost("{plantingId:int}/generate")]
    [Authorize(Policy = Permissions.YieldPredictionGenerate)]
    public async Task<IActionResult> Generate(int plantingId)
    {
        var preview = await BuildFeaturePreview(plantingId);
        if (preview is null) return NotFound();

        var mlResult = _ml.PredictYieldPerHectare(preview, preview.HistoricalYields);
        var perHectare = mlResult?.YieldKgPerHectare;
        var method = mlResult?.Method ?? "HistoricalMeanBaseline";
        var isMl = mlResult?.IsMachineLearningModel ?? false;
        var status = mlResult is null
            ? YieldPredictionStatuses.InsufficientData
            : (isMl ? YieldPredictionStatuses.MachineLearningEstimate : YieldPredictionStatuses.BaselineEstimate);
        var readinessMsg = mlResult?.ReadinessMessage ?? ReadinessMessage(preview.HistoricalSeasonCount, method);

        var prediction = new YieldPrediction
        {
            FarmId = preview.FarmId,
            PlantingId = preview.PlantingId,
            AreaHectares = preview.AreaHectares,
            HistoricalYieldKgPerHectare = perHectare,
            PredictedQuantityKg = perHectare.HasValue ? decimal.Round(perHectare.Value * preview.AreaHectares, 2) : null,
            TrainingSeasonCount = preview.HistoricalSeasonCount,
            Status = status,
            Method = method,
            FeaturesJson = JsonSerializer.Serialize(preview)
        };
        _db.YieldPredictions.Add(prediction);
        await _db.SaveChangesAsync();
        var cropName = preview.CropName;
        return Ok(new YieldPredictionDto(prediction.Id, prediction.FarmId, prediction.PlantingId, cropName,
            prediction.AreaHectares, prediction.PredictedQuantityKg, prediction.HistoricalYieldKgPerHectare,
            prediction.TrainingSeasonCount, prediction.Status, prediction.Method, isMl,
            prediction.GeneratedAtUtc, readinessMsg));
    }

    private async Task<YieldFeaturePreviewDto?> BuildFeaturePreview(int plantingId)
    {
        var userId = TryGetUserId(out var id) ? id : 0;
        var planting = await _db.Plantings.AsNoTracking()
            .Where(x => x.Id == plantingId)
            .Select(x => new
            {
                x.Id, x.FieldId, x.Field!.FarmId, x.Field.Area, SoilType = x.Field.SoilType, OwnerId = x.Field.Farm!.OwnerId,
                x.CropId, CropName = x.Crop!.Name, CropCategory = x.Crop.Category, x.Crop.GrowthDays, x.PlantingDate
            }).FirstOrDefaultAsync();
        if (planting is null || (!User.IsInRole("Admin") && (userId == 0 || planting.OwnerId != userId))) return null;

        var care = await _db.CareSchedules.AsNoTracking().Where(x => x.PlantingId == plantingId)
            .GroupBy(_ => 1).Select(g => new
            {
                Completed = g.Count(x => x.CompletedAt != null),
                Planned = g.Count()
            }).FirstOrDefaultAsync();
        var pestCount = await _db.PestIncidents.AsNoTracking().CountAsync(x => x.PlantingId == plantingId);
        var end = DateTime.UtcNow;
        var sensorReadings = await _db.SensorReadings.AsNoTracking()
            .Where(x => x.SensorDevice!.FieldId == planting.FieldId && x.MeasuredAtUtc >= planting.PlantingDate && x.MeasuredAtUtc <= end)
            .Select(x => new { x.TemperatureC, x.AirHumidityPercent, x.SoilMoisturePercent, x.LightLux }).ToListAsync();
        var archivedReadings = await _db.SensorReadingAggregates.AsNoTracking()
            .Where(x => x.SensorDevice!.FieldId == planting.FieldId && x.BucketStartUtc >= planting.PlantingDate && x.BucketStartUtc <= end)
            .Select(x => new { x.TemperatureCount, x.TemperatureAverage, x.AirHumidityCount, x.AirHumidityAverage, x.SoilMoistureCount, x.SoilMoistureAverage, x.LightLuxCount, x.LightLuxAverage }).ToListAsync();
        decimal? Average(IEnumerable<decimal?> raw, IEnumerable<(decimal? Value, int Count)> archived)
        {
            var values = raw.Where(x => x.HasValue).Select(x => x!.Value).ToList();
            var count = values.Count;
            var sum = values.Sum();
            foreach (var item in archived.Where(x => x.Value.HasValue && x.Count > 0))
            {
                sum += item.Value!.Value * item.Count;
                count += item.Count;
            }
            return count > 0 ? decimal.Round(sum / count, 2) : null;
        }
        var historicalYields = await GetHistoricalYields(planting.FarmId, planting.CropId, planting.Id);
        return new YieldFeaturePreviewDto(planting.Id, planting.FarmId, planting.CropId, planting.CropName, planting.CropCategory,
            planting.SoilType, planting.GrowthDays, Convert.ToDecimal(planting.Area), planting.PlantingDate,
            care?.Completed ?? 0, care?.Planned ?? 0, pestCount,
            Average(sensorReadings.Select(x => x.TemperatureC), archivedReadings.Select(x => (x.TemperatureAverage, x.TemperatureCount))),
            Average(sensorReadings.Select(x => x.AirHumidityPercent), archivedReadings.Select(x => (x.AirHumidityAverage, x.AirHumidityCount))),
            Average(sensorReadings.Select(x => x.SoilMoisturePercent), archivedReadings.Select(x => (x.SoilMoistureAverage, x.SoilMoistureCount))),
            Average(sensorReadings.Select(x => x.LightLux), archivedReadings.Select(x => (x.LightLuxAverage, x.LightLuxCount))), null,
            historicalYields.Count, historicalYields, historicalYields.Count >= MinimumTrainingSeasons,
            ReadinessMessage(historicalYields.Count));
    }

    private async Task<List<HistoricalYieldDto>> GetHistoricalYields(int farmId, int? cropId, int? excludePlantingId = null)
    {
        var query = _db.Harvests.AsNoTracking().Where(x => x.Planting!.Field!.FarmId == farmId);
        if (cropId.HasValue) query = query.Where(x => x.Planting!.CropId == cropId.Value);
        if (excludePlantingId.HasValue) query = query.Where(x => x.PlantingId != excludePlantingId.Value);
        if (!User.IsInRole("Admin") && TryGetUserId(out var userId))
            query = query.Where(x => x.Planting!.Field!.Farm!.OwnerId == userId);
        var seasons = await query.GroupBy(x => new
        {
            x.PlantingId, x.Planting!.PlantingDate, x.Planting.FieldId, x.Planting.Field!.Area, x.Planting.Field.SoilType,
            x.Planting.Crop!.Name, x.Planting.Crop.Category, x.Planting.Crop.GrowthDays
        }).Select(g => new
        {
            PlantingId = g.Key.PlantingId,
            PlantingDate = g.Key.PlantingDate,
            FieldId = g.Key.FieldId,
            Area = g.Key.Area,
            CropName = g.Key.Name,
            CropCategory = g.Key.Category,
            SoilType = g.Key.SoilType,
            GrowthDays = g.Key.GrowthDays,
            QuantityKg = g.Sum(x => x.QuantityKg),
            LastHarvestDate = g.Max(x => x.HarvestDate)
        }).Where(x => x.Area > 0).ToListAsync();

        var records = new List<HistoricalYieldDto>();
        foreach (var season in seasons)
        {
            var careRows = await _db.CareSchedules.AsNoTracking().Where(x => x.PlantingId == season.PlantingId)
                .Select(x => new { x.TaskType, x.CompletedAt }).ToListAsync();
            var pestCount = await _db.PestIncidents.AsNoTracking().CountAsync(x => x.PlantingId == season.PlantingId);
            var sensors = await _db.SensorReadings.AsNoTracking()
                .Where(x => x.SensorDevice!.FieldId == season.FieldId &&
                            x.MeasuredAtUtc >= season.PlantingDate && x.MeasuredAtUtc <= season.LastHarvestDate)
                .Select(x => new { x.TemperatureC, x.AirHumidityPercent, x.SoilMoisturePercent, x.LightLux })
                .ToListAsync();
            var archivedSensors = await _db.SensorReadingAggregates.AsNoTracking()
                .Where(x => x.SensorDevice!.FieldId == season.FieldId &&
                            x.BucketStartUtc >= season.PlantingDate && x.BucketStartUtc <= season.LastHarvestDate)
                .Select(x => new
                {
                    x.TemperatureCount, x.TemperatureAverage, x.AirHumidityCount, x.AirHumidityAverage,
                    x.SoilMoistureCount, x.SoilMoistureAverage, x.LightLuxCount, x.LightLuxAverage
                }).ToListAsync();
            decimal? Average(IEnumerable<decimal?> values, IEnumerable<(decimal? Value, int Count)> archivedValues)
            {
                var data = values.Where(x => x.HasValue).Select(x => x!.Value).ToList();
                var count = data.Count;
                var sum = data.Sum();
                foreach (var item in archivedValues.Where(x => x.Value.HasValue && x.Count > 0))
                {
                    sum += item.Value!.Value * item.Count;
                    count += item.Count;
                }
                return count > 0 ? decimal.Round(sum / count, 2) : null;
            }
            var quantity = Convert.ToDecimal(season.QuantityKg);
            var area = Convert.ToDecimal(season.Area);
            records.Add(new HistoricalYieldDto(
                season.PlantingId, season.PlantingDate, season.LastHarvestDate, season.CropName,
                season.CropCategory, season.SoilType, season.GrowthDays, area, quantity, decimal.Round(quantity / area, 2),
                careRows.Count(x => x.CompletedAt.HasValue),
                careRows.Count(x => x.TaskType.Contains("Tưới", StringComparison.OrdinalIgnoreCase)),
                careRows.Count(x => x.TaskType.Contains("phân", StringComparison.OrdinalIgnoreCase)),
                pestCount,
                Average(sensors.Select(x => x.TemperatureC), archivedSensors.Select(x => ((decimal?)x.TemperatureAverage, x.TemperatureCount))),
                Average(sensors.Select(x => x.AirHumidityPercent), archivedSensors.Select(x => (x.AirHumidityAverage, x.AirHumidityCount))),
                Average(sensors.Select(x => x.SoilMoisturePercent), archivedSensors.Select(x => (x.SoilMoistureAverage, x.SoilMoistureCount))),
                Average(sensors.Select(x => x.LightLux), archivedSensors.Select(x => (x.LightLuxAverage, x.LightLuxCount))), null));
        }
        return records;
    }

    private async Task<bool> CanAccessFarmAsync(int farmId) => User.IsInRole("Admin")
        ? await _db.Farms.AsNoTracking().AnyAsync(x => x.Id == farmId)
        : TryGetUserId(out var userId) && await _ownership.OwnsFarmAsync(farmId, userId);

    private bool TryGetUserId(out int userId) => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);

    private static string ReadinessMessage(int count, string? method = null)
    {
        if (!string.IsNullOrWhiteSpace(method) && method.Contains("ML.NET", StringComparison.OrdinalIgnoreCase))
            return $"Dự báo bằng mô hình ML.NET SdcaRegression huấn luyện từ {count} vụ thu hoạch thực tế.";
        if (count >= 4)
            return $"Đã đủ {count} vụ thu hoạch lịch sử — sẵn sàng huấn luyện tự động ML.NET SdcaRegression.";
        if (count >= MinimumTrainingSeasons)
            return $"Đủ {count} vụ cho ước lượng HistoricalMeanBaseline (thêm 1 vụ nữa để kích hoạt ML.NET SdcaRegression).";
        return $"Cần tối thiểu {MinimumTrainingSeasons} vụ thu hoạch trước đó cho Baseline và 4 vụ cho ML.NET; hiện có {count}.";
    }

    private static YieldPredictionDto Map(YieldPrediction x)
    {
        var isMl = x.Method.Contains("ML.NET", StringComparison.OrdinalIgnoreCase);
        return new(x.Id, x.FarmId, x.PlantingId,
            x.Planting?.Crop?.Name ?? "", x.AreaHectares, x.PredictedQuantityKg, x.HistoricalYieldKgPerHectare,
            x.TrainingSeasonCount, x.Status, x.Method, isMl, x.GeneratedAtUtc,
            ReadinessMessage(x.TrainingSeasonCount, x.Method));
    }

}
