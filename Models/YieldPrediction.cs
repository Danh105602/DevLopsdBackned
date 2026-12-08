using System.ComponentModel.DataAnnotations;

namespace WebApplication1.Models;

public static class YieldPredictionStatuses
{
    public const string InsufficientData = "InsufficientData";
    public const string BaselineEstimate = "BaselineEstimate";
    public const string MachineLearningEstimate = "MachineLearningEstimate";
}

public class YieldPrediction
{
    public int Id { get; set; }
    public int FarmId { get; set; }
    public int PlantingId { get; set; }
    public decimal AreaHectares { get; set; }
    public decimal? PredictedQuantityKg { get; set; }
    public decimal? HistoricalYieldKgPerHectare { get; set; }
    public int TrainingSeasonCount { get; set; }
    [Required, MaxLength(40)] public string Status { get; set; } = YieldPredictionStatuses.InsufficientData;
    [Required, MaxLength(40)] public string Method { get; set; } = "HistoricalMeanBaseline";
    public string FeaturesJson { get; set; } = "{}";
    public DateTime GeneratedAtUtc { get; set; } = DateTime.UtcNow;
    public Farm? Farm { get; set; }
    public Planting? Planting { get; set; }
}
