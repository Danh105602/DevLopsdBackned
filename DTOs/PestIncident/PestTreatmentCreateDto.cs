using System.ComponentModel.DataAnnotations;

namespace WebApplication1.DTOs.PestIncident
{
    public class PestTreatmentCreateDto
    {
        [Required, MaxLength(30)] public string TreatmentMethod { get; set; } = string.Empty;
        [MaxLength(150)] public string ProductName { get; set; } = string.Empty;
        [MaxLength(100)] public string ActiveIngredient { get; set; } = string.Empty;
        [MaxLength(50)] public string Dosage { get; set; } = string.Empty;
        [Range(typeof(decimal), "0", "999999999")] public decimal? TreatedArea { get; set; }
        [Range(0, 90)] public int? PreHarvestIntervalDays { get; set; }
        [Range(typeof(decimal), "0", "999999999999")] public decimal? CostVnd { get; set; }
        public bool AutoCreateFollowUpTask { get; set; } = true;
        [Range(1, 30)] public int FollowUpDays { get; set; } = 3;
        public bool AutoRecordExpense { get; set; } = true;
        public DateTime TreatmentDate { get; set; }
        [MaxLength(1000)] public string Notes { get; set; } = string.Empty;
    }
}
