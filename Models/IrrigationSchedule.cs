using System.ComponentModel.DataAnnotations;

namespace WebApplication1.Models;

public class IrrigationSchedule
{
    public int Id { get; set; }

    public int SensorDeviceId { get; set; }

    [Required, MaxLength(100)]
    public string Name { get; set; } = string.Empty;

    /// <summary>Comma-separated ISO day numbers 1 (Mon) .. 7 (Sun), e.g. "1,2,3,4,5,6,7".</summary>
    [Required, MaxLength(30)]
    public string DaysOfWeek { get; set; } = "1,2,3,4,5,6,7";

    /// <summary>Local Vietnam time (GMT+7) in HH:mm format, e.g. "06:00".</summary>
    [Required, MaxLength(5)]
    public string StartTimeLocal { get; set; } = "06:00";

    [Range(10, 1800)]
    public int DurationSeconds { get; set; } = 300;

    /// <summary>Skip scheduled watering if latest soil moisture is already above this percent.</summary>
    [Range(0, 100)]
    public decimal? MaxSoilMoisturePercent { get; set; } = 60;

    /// <summary>Skip scheduled watering if today's forecast rain probability is at least this percent.</summary>
    [Range(0, 100)]
    public int? SkipIfRainProbabilityAtLeast { get; set; } = 60;

    public bool IsEnabled { get; set; } = true;

    [MaxLength(10)]
    public string? LastTriggeredDateLocal { get; set; }

    [MaxLength(200)]
    public string? LastRunStatus { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public SensorDevice? SensorDevice { get; set; }
}
