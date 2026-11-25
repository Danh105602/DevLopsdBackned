using System.ComponentModel.DataAnnotations;

namespace WebApplication1.DTOs.PestIncident
{
    public class PestIncidentCreateDto
    {
        [Range(1, int.MaxValue)]
        public int PlantingId { get; set; }

        [Required, MaxLength(20)]
        public string IncidentType { get; set; } = "Pest";

        [Required, MaxLength(20)]
        public string IdentificationStatus { get; set; } = "Suspected";

        [Required]
        [MaxLength(100)]
        public string PestName { get; set; } = string.Empty;

        [Required]
        [MaxLength(20)]
        public string Severity { get; set; } = string.Empty;

        public DateTime DetectedDate { get; set; }

        [Range(typeof(decimal), "0", "999999999")]
        public decimal? AffectedArea { get; set; }

        [MaxLength(1000)]
        public string Symptoms { get; set; } = string.Empty;

        [MaxLength(1000)]
        public string Treatment { get; set; } = string.Empty;

        [MaxLength(1000)]
        public string Notes { get; set; } = string.Empty;
    }
}
