namespace WebApplication1.DTOs.PestIncident
{
    public class PestIncidentResponseDto
    {
        public int Id { get; set; }
        public int PlantingId { get; set; }
        public string FarmName { get; set; } = string.Empty;
        public int FarmId { get; set; }
        public string FieldName { get; set; } = string.Empty;
        public int FieldId { get; set; }
        public string CropName { get; set; } = string.Empty;
        public int CropId { get; set; }
        public string? ReportedBy { get; set; }
        public string PestName { get; set; } = string.Empty;
        public string IncidentType { get; set; } = string.Empty;
        public string IdentificationStatus { get; set; } = string.Empty;
        public string Severity { get; set; } = string.Empty;
        public DateTime DetectedDate { get; set; }
        public decimal? AffectedArea { get; set; }
        public string Symptoms { get; set; } = string.Empty;
        public string Treatment { get; set; } = string.Empty;
        public string Status { get; set; } = string.Empty;
        public DateTime? ResolutionDate { get; set; }
        public string Notes { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public DateTime? ActivePhiUntil { get; set; }
        public decimal TotalTreatmentCostVnd { get; set; }
        public string? ResistanceWarning { get; set; }
        public List<PestTreatmentResponseDto> Treatments { get; set; } = [];
        public List<PestInspectionResponseDto> Inspections { get; set; } = [];
        public List<PestAttachmentResponseDto> Attachments { get; set; } = [];
    }
}
