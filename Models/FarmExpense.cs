using System.ComponentModel.DataAnnotations;

namespace WebApplication1.Models;

public static class ExpenseCategories
{
    public const string Seeds = "Seeds";
    public const string Fertilizer = "Fertilizer";
    public const string Pesticides = "Pesticides";
    public const string Labor = "Labor";
    public const string Irrigation = "Irrigation";
    public const string Transport = "Transport";
    public const string Other = "Other";
    public static IReadOnlyList<string> All { get; } = [Seeds, Fertilizer, Pesticides, Labor, Irrigation, Transport, Other];
}

public class FarmExpense
{
    public int Id { get; set; }
    public int FarmId { get; set; }
    public int? PlantingId { get; set; }
    [Required, MaxLength(30)] public string Category { get; set; } = ExpenseCategories.Other;
    [Required, MaxLength(160)] public string Description { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public DateTime ExpenseDate { get; set; }
    [MaxLength(500)] public string? Notes { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public Farm? Farm { get; set; }
    public Planting? Planting { get; set; }
}
