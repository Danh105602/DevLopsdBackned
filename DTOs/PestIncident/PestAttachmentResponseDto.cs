namespace WebApplication1.DTOs.PestIncident
{
    public class PestAttachmentResponseDto
    {
        public int Id { get; set; }
        public int StoredFileId { get; set; }
        public string FileName { get; set; } = string.Empty;
        public string ContentType { get; set; } = string.Empty;
        public string Category { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public string DownloadUrl { get; set; } = string.Empty;
    }
}
