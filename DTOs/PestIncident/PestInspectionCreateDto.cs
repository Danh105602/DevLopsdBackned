using System.ComponentModel.DataAnnotations;
using WebApplication1.Models;

namespace WebApplication1.DTOs.PestIncident
{
    public class PestInspectionCreateDto
    {
        public DateTime InspectionDate { get; set; }
        [Required, MaxLength(20)] public string Severity { get; set; } = PestIncidentSeverities.Medium;
        [Range(typeof(decimal), "0", "999999999")] public decimal? AffectedArea { get; set; }
        [MaxLength(1000)] public string Symptoms { get; set; } = string.Empty;
        [Required, MaxLength(30)] public string Assessment { get; set; } = "Unchanged";
        [MaxLength(1000)] public string Notes { get; set; } = string.Empty;
    }
}
