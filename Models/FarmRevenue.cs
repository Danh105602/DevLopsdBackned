using System.ComponentModel.DataAnnotations;

namespace WebApplication1.Models;

public class FarmRevenue
{
    public int Id { get; set; }
    public int FarmId { get; set; }
    public int? PlantingId { get; set; }
    public int? HarvestId { get; set; }
    [Required, MaxLength(160)] public string Description { get; set; } = string.Empty;
    public decimal QuantityKg { get; set; }
    public decimal UnitPricePerKg { get; set; }
    public decimal Amount { get; set; }
    public DateTime RevenueDate { get; set; }
    [MaxLength(500)] public string? Notes { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public Farm? Farm { get; set; }
    public Planting? Planting { get; set; }
    public Harvest? Harvest { get; set; }
}
