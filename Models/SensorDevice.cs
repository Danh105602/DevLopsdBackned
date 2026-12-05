using System.ComponentModel.DataAnnotations;

namespace WebApplication1.Models;

public class SensorDevice
{
    public int Id { get; set; }

    [Required, MaxLength(80)]
    public string DeviceCode { get; set; } = string.Empty;

    [Required, MaxLength(100)]
    public string Name { get; set; } = string.Empty;

    public int FieldId { get; set; }

    [Required, MaxLength(64)]
    public string ApiKeyHash { get; set; } = string.Empty;

    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? RevokedAt { get; set; }
    public DateTime? LastSeenAt { get; set; }

    [Required, MaxLength(20)]
    public string IrrigationMode { get; set; } = IrrigationModes.Manual;
    public bool PumpDesiredOn { get; set; }
    public bool PumpEmergencyStopped { get; set; }
    public decimal SoilMoistureStartThresholdPercent { get; set; } = 30;
    public int PumpMaxRunSeconds { get; set; } = 300;
    public int PumpCooldownSeconds { get; set; } = 600;
    public DateTime? PumpStartedAtUtc { get; set; }
    public DateTime? PumpNextAllowedAtUtc { get; set; }
    public DateTime? PumpStateChangedAtUtc { get; set; }
    [MaxLength(160)]
    public string? PumpLastReason { get; set; }

    public Field? Field { get; set; }
    public ICollection<SensorReading> Readings { get; set; } = new List<SensorReading>();
}

public static class IrrigationModes
{
    public const string Manual = "Manual";
    public const string Automatic = "Automatic";
    public const string Smart = "Smart";
    public static bool IsValid(string? value) => value is Manual or Automatic or Smart;
}
