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
        public DateTime TreatmentDate { get; set; }
        [MaxLength(1000)] public string Notes { get; set; } = string.Empty;
    }
}
