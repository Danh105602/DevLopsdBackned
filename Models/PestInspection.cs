using System.ComponentModel.DataAnnotations;

namespace WebApplication1.Models
{
    public class PestInspection
    {
        public int Id { get; set; }
        public int PestIncidentId { get; set; }
        public DateTime InspectionDate { get; set; }
        [Required, MaxLength(20)] public string Severity { get; set; } = PestIncidentSeverities.Medium;
        public decimal? AffectedArea { get; set; }
        [MaxLength(1000)] public string Symptoms { get; set; } = string.Empty;
        [Required, MaxLength(30)] public string Assessment { get; set; } = "Unchanged";
        [MaxLength(1000)] public string Notes { get; set; } = string.Empty;
        public int InspectedByUserId { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public PestIncident? PestIncident { get; set; }
        public User? InspectedBy { get; set; }
    }
}
