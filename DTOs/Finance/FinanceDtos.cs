using System.ComponentModel.DataAnnotations;

namespace WebApplication1.DTOs.Finance;

public sealed class FarmExpenseCreateDto
{
    [Range(1, int.MaxValue)] public int FarmId { get; set; }
    public int? PlantingId { get; set; }
    [Required, MaxLength(30)] public string Category { get; set; } = "Other";
    [Required, MaxLength(160)] public string Description { get; set; } = string.Empty;
    [Range(typeof(decimal), "0.01", "9999999999999999")] public decimal Amount { get; set; }
    public DateTime ExpenseDate { get; set; }
    [MaxLength(500)] public string? Notes { get; set; }
}

public sealed class FarmRevenueCreateDto
{
    [Range(1, int.MaxValue)] public int FarmId { get; set; }
    public int? PlantingId { get; set; }
    public int? HarvestId { get; set; }
    [Required, MaxLength(160)] public string Description { get; set; } = string.Empty;
    [Range(typeof(decimal), "0.001", "999999999999")] public decimal QuantityKg { get; set; }
    [Range(typeof(decimal), "0.01", "999999999999")] public decimal UnitPricePerKg { get; set; }
    public DateTime RevenueDate { get; set; }
    [MaxLength(500)] public string? Notes { get; set; }
}

public sealed record FarmExpenseDto(int Id, int FarmId, int? PlantingId, string Category, string Description, decimal Amount, DateTime ExpenseDate, string? Notes);
public sealed record FarmRevenueDto(int Id, int FarmId, int? PlantingId, int? HarvestId, string Description, decimal QuantityKg, decimal UnitPricePerKg, decimal Amount, DateTime RevenueDate, string? Notes);
public sealed record ExpenseCategoryDto(string Key, string Label);

public sealed record FinancialReportDto(
    int FarmId,
    int? PlantingId,
    DateTime? From,
    DateTime? To,
    decimal TotalCost,
    decimal Revenue,
    decimal Profit,
    decimal? RoiPercent,
    IReadOnlyList<CategoryTotalDto> ExpensesByCategory,
    IReadOnlyList<CategoryTotalDto> RevenueByCrop);

public sealed record CategoryTotalDto(string Name, decimal Amount);

public sealed class FinancialScenarioDto
{
    [Range(1, int.MaxValue)] public int PlantingId { get; set; }
    [Range(typeof(decimal), "0", "999999999999")] public decimal UnitPricePerKg { get; set; }
    [Range(typeof(decimal), "0", "9999999999999999")] public decimal EstimatedCost { get; set; }
}

public sealed record FinancialScenarioResultDto(
    int PlantingId,
    decimal? PredictedQuantityKg,
    decimal? UnitPricePerKg,
    decimal? EstimatedRevenue,
    decimal? EstimatedCost,
    decimal? EstimatedProfit,
    bool IsForecast,
    string Status);
