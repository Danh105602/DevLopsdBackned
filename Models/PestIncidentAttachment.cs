namespace WebApplication1.Models
{
    public class PestIncidentAttachment
    {
        public int Id { get; set; }
        public int PestIncidentId { get; set; }
        public int StoredFileId { get; set; }
        public string Category { get; set; } = "Detection";
        public int UploadedByUserId { get; set; }
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
        public PestIncident? PestIncident { get; set; }
        public StoredFile? StoredFile { get; set; }
        public User? UploadedBy { get; set; }
    }
}
