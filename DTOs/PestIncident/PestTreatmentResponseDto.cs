namespace WebApplication1.DTOs.PestIncident
{
    public class PestTreatmentResponseDto
    {
        public int Id { get; set; }
        public string TreatmentMethod { get; set; } = string.Empty;
        public string ProductName { get; set; } = string.Empty;
        public string ActiveIngredient { get; set; } = string.Empty;
        public string Dosage { get; set; } = string.Empty;
        public decimal? TreatedArea { get; set; }
        public int? PreHarvestIntervalDays { get; set; }
        public DateTime? SafeHarvestDate { get; set; }
        public decimal? CostVnd { get; set; }
        public DateTime TreatmentDate { get; set; }
        public string? PerformedBy { get; set; }
        public string Notes { get; set; } = string.Empty;
        public string? ResistanceWarning { get; set; }
        public bool FollowUpTaskCreated { get; set; }
        public bool ExpenseRecorded { get; set; }
    }
}
