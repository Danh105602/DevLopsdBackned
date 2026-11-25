namespace WebApplication1.DTOs.PestIncident
{
    public class PestInspectionResponseDto
    {
        public int Id { get; set; }
        public DateTime InspectionDate { get; set; }
        public string Severity { get; set; } = string.Empty;
        public decimal? AffectedArea { get; set; }
        public string Symptoms { get; set; } = string.Empty;
        public string Assessment { get; set; } = string.Empty;
        public string Notes { get; set; } = string.Empty;
        public string? InspectedBy { get; set; }
    }
}
