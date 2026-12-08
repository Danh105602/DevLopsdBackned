using System.ComponentModel.DataAnnotations;

namespace WebApplication1.DTOs.Sensors;

public sealed class IrrigationScheduleCreateDto
{
    [Required]
    public int SensorDeviceId { get; set; }

    [Required, MaxLength(100)]
    public string Name { get; set; } = string.Empty;

    /// <summary>Comma-separated ISO days 1..7 (1=Mon, 7=Sun).</summary>
    [Required, MaxLength(30)]
    public string DaysOfWeek { get; set; } = "1,2,3,4,5,6,7";

    /// <summary>Vietnam local time HH:mm (00:00..23:59).</summary>
    [Required, RegularExpression(@"^([01]\d|2[0-3]):[0-5]\d$", ErrorMessage = "Giờ tưới phải đúng định dạng HH:mm (ví dụ 06:00).")]
    public string StartTimeLocal { get; set; } = "06:00";

    [Range(10, 1800)]
    public int DurationSeconds { get; set; } = 300;

    [Range(0, 100)]
    public decimal? MaxSoilMoisturePercent { get; set; } = 60;

    [Range(0, 100)]
    public int? SkipIfRainProbabilityAtLeast { get; set; } = 60;

    public bool IsEnabled { get; set; } = true;
}

public sealed record IrrigationScheduleDto(
    int Id,
    int SensorDeviceId,
    string SensorDeviceName,
    string Name,
    string DaysOfWeek,
    string StartTimeLocal,
    int DurationSeconds,
    decimal? MaxSoilMoisturePercent,
    int? SkipIfRainProbabilityAtLeast,
    bool IsEnabled,
    string? LastTriggeredDateLocal,
    string? LastRunStatus,
    DateTime CreatedAt);
