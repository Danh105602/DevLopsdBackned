namespace WebApplication1.DTOs.PestIncident
{
    public class PestIncidentFilterDto
    {
        public string? Search { get; set; }
        public int? FarmId { get; set; }
        public int? FieldId { get; set; }
        public int? CropId { get; set; }
        public string? Severity { get; set; }
        public string? Status { get; set; }
        public DateTime? From { get; set; }
        public DateTime? To { get; set; }
    }
}
