using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http;

namespace WebApplication1.DTOs.PestIncident;

public sealed class PestIncidentAttachmentUploadDto
{
    [Required]
    public IFormFile? File { get; set; }

    [StringLength(30)]
    public string Category { get; set; } = "Detection";
}
