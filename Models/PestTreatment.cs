using System.ComponentModel.DataAnnotations;

namespace WebApplication1.Models
{
    public class PestTreatment
    {
        public int Id { get; set; }
        public int PestIncidentId { get; set; }
        [Required, MaxLength(30)] public string TreatmentMethod { get; set; } = string.Empty;
        [MaxLength(150)] public string ProductName { get; set; } = string.Empty;
        [MaxLength(100)] public string ActiveIngredient { get; set; } = string.Empty;
        [MaxLength(50)] public string Dosage { get; set; } = string.Empty;
        public decimal? TreatedArea { get; set; }
        public int? PreHarvestIntervalDays { get; set; }
        public decimal? CostVnd { get; set; }
        public DateTime TreatmentDate { get; set; }
        public int PerformedByUserId { get; set; }
        [MaxLength(1000)] public string Notes { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public PestIncident? PestIncident { get; set; }
        public User? PerformedBy { get; set; }
    }
}
