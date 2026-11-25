using System.ComponentModel.DataAnnotations;

namespace WebApplication1.Models
{
    public static class PestIncidentSeverities
    {
        public const string Low = "Thấp";
        public const string Medium = "Trung bình";
        public const string High = "Cao";
        public const string Critical = "Nghiêm trọng";

        public static bool IsValid(string? severity) =>
            severity is Low or Medium or High or Critical;
    }

    public static class PestIncidentTypes
    {
        public const string Pest = "Pest";
        public const string Disease = "Disease";
        public const string Nutrition = "Nutrition";
        public const string Environment = "Environment";
        public const string Other = "Other";
        public static bool IsValid(string? value) => value is Pest or Disease or Nutrition or Environment or Other;
    }

    public static class PestIdentificationStatuses
    {
        public const string Unidentified = "Unidentified";
        public const string Suspected = "Suspected";
        public const string Confirmed = "Confirmed";
        public static bool IsValid(string? value) => value is Unidentified or Suspected or Confirmed;
    }

    public static class PestIncidentStatuses
    {
        public const string Open = "Open";
        public const string Treated = "Treated";
        public const string Resolved = "Resolved";

        public static bool IsValid(string? status) =>
            status is Open or Treated or Resolved;
    }

    public class PestIncident
    {
        public int Id { get; set; }

        public int PlantingId { get; set; }

        public int? ReportedByUserId { get; set; }

        [Required]
        [MaxLength(20)]
        public string IncidentType { get; set; } = PestIncidentTypes.Pest;

        [Required]
        [MaxLength(20)]
        public string IdentificationStatus { get; set; } = PestIdentificationStatuses.Suspected;

        [Required]
        [MaxLength(100)]
        public string PestName { get; set; } = string.Empty;

        [Required]
        [MaxLength(20)]
        public string Severity { get; set; } = PestIncidentSeverities.Medium;

        public DateTime DetectedDate { get; set; }

        public decimal? AffectedArea { get; set; }

        [MaxLength(1000)]
        public string Symptoms { get; set; } = string.Empty;

        [MaxLength(1000)]
        public string Treatment { get; set; } = string.Empty;

        [Required]
        [MaxLength(20)]
        public string Status { get; set; } = PestIncidentStatuses.Open;

        public DateTime? ResolutionDate { get; set; }

        [MaxLength(1000)]
        public string Notes { get; set; } = string.Empty;

        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        public Planting? Planting { get; set; }
        public User? ReportedBy { get; set; }
        public ICollection<PestTreatment> Treatments { get; set; } = new List<PestTreatment>();
        public ICollection<PestInspection> Inspections { get; set; } = new List<PestInspection>();
        public ICollection<PestIncidentAttachment> Attachments { get; set; } = new List<PestIncidentAttachment>();
    }
}
