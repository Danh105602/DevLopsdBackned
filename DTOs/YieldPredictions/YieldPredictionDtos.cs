namespace WebApplication1.DTOs.YieldPredictions;

public sealed record YieldPredictionDto(
    int Id,
    int FarmId,
    int PlantingId,
    string CropName,
    decimal AreaHectares,
    decimal? PredictedQuantityKg,
    decimal? HistoricalYieldKgPerHectare,
    int TrainingSeasonCount,
    string Status,
    string Method,
    bool IsMachineLearningModel,
    DateTime GeneratedAtUtc,
    string ReadinessMessage);

public sealed record YieldFeaturePreviewDto(
    int PlantingId,
    int FarmId,
    int CropId,
    string CropName,
    string CropCategory,
    string SoilType,
    int GrowthDays,
    decimal AreaHectares,
    DateTime PlantingDate,
    int CompletedCareCount,
    int PlannedCareCount,
    int PestIncidentCount,
    decimal? AverageTemperatureC,
    decimal? AverageAirHumidityPercent,
    decimal? AverageSoilMoisturePercent,
    decimal? AverageLightLux,
    decimal? HistoricalRainfallMm,
    int HistoricalSeasonCount,
    IReadOnlyList<HistoricalYieldDto> HistoricalYields,
    bool ModelReady,
    string StatusMessage);

public sealed record HistoricalYieldDto(
    int PlantingId,
    DateTime PlantingDate,
    DateTime LastHarvestDate,
    string CropName,
    string CropCategory,
    string SoilType,
    int GrowthDays,
    decimal AreaHectares,
    decimal HarvestedQuantityKg,
    decimal YieldKgPerHectare,
    int CompletedCareCount,
    int IrrigationCount,
    int FertilizerCount,
    int PestIncidentCount,
    decimal? AverageTemperatureC,
    decimal? AverageAirHumidityPercent,
    decimal? AverageSoilMoisturePercent,
    decimal? AverageLightLux,
    decimal? HistoricalRainfallMm);

public sealed record YieldModelEvaluationDto(
    string Method,
    int SeasonCount,
    decimal? MaeKgPerHectare,
    decimal? RmseKgPerHectare,
    decimal? RSquared,
    string StatusMessage);
