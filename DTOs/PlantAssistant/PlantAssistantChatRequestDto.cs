using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http;

namespace WebApplication1.DTOs.PlantAssistant;

public sealed class PlantAssistantChatRequestDto
{
    [StringLength(2000)]
    public string Message { get; set; } = string.Empty;

    [Range(1, int.MaxValue)]
    public int? PlantingId { get; set; }

    // JSON array of the recent { role, text } turns. Kept as one form field for multipart uploads.
    public string? HistoryJson { get; set; }

    public IFormFile? Image { get; set; }
}
