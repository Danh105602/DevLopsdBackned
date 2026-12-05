using System.ComponentModel.DataAnnotations;

namespace WebApplication1.DTOs.Sensors;

public class SensorDeviceCreateDto
{
    [Range(1, int.MaxValue)]
    public int FieldId { get; set; }

    [Required, MaxLength(100)]
    public string Name { get; set; } = string.Empty;
}

public class SensorDeviceUpdateDto
{
    [Required, MaxLength(100)]
    public string Name { get; set; } = string.Empty;
}

public class SensorDeviceDto
{
    public int Id { get; set; }
    public string DeviceCode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public int FieldId { get; set; }
    public bool IsActive { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? LastSeenAt { get; set; }
    public DateTime? RevokedAt { get; set; }
    public string IrrigationMode { get; set; } = "Manual";
    public bool PumpDesiredOn { get; set; }
    public bool PumpEmergencyStopped { get; set; }
    public decimal SoilMoistureStartThresholdPercent { get; set; }
    public int PumpMaxRunSeconds { get; set; }
    public int PumpCooldownSeconds { get; set; }
    public DateTime? PumpStartedAtUtc { get; set; }
    public DateTime? PumpNextAllowedAtUtc { get; set; }
    public DateTime? PumpStateChangedAtUtc { get; set; }
    public string? PumpLastReason { get; set; }
}

public class ProvisionedSensorDeviceDto : SensorDeviceDto
{
    public string ApiKey { get; set; } = string.Empty;
}

public sealed class IrrigationSettingsDto
{
    [Required, MaxLength(20)]
    public string Mode { get; set; } = "Manual";

    [Range(typeof(decimal), "0", "100")]
    public decimal SoilMoistureStartThresholdPercent { get; set; } = 30;

    [Range(10, 1800)]
    public int PumpMaxRunSeconds { get; set; } = 300;

    [Range(30, 86400)]
    public int PumpCooldownSeconds { get; set; } = 600;
}

public sealed record PumpCommandDto(
    int SensorDeviceId,
    bool PumpOn,
    bool EmergencyStopped,
    string Mode,
    int MaxRunSeconds,
    int CooldownSeconds,
    DateTime? PumpStartedAtUtc,
    DateTime? NextAllowedAtUtc,
    string? Reason,
    DateTime? ChangedAtUtc);

public sealed record IrrigationPumpStateDto(
    int SensorDeviceId,
    bool PumpDesiredOn,
    bool PumpEmergencyStopped,
    string IrrigationMode,
    decimal SoilMoistureStartThresholdPercent,
    int PumpMaxRunSeconds,
    int PumpCooldownSeconds,
    DateTime? PumpStartedAtUtc,
    DateTime? PumpNextAllowedAtUtc,
    DateTime? PumpStateChangedAtUtc,
    string? PumpLastReason);
