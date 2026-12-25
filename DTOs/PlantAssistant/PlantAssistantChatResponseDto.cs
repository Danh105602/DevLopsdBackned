namespace WebApplication1.DTOs.PlantAssistant;

public sealed record PlantAssistantChatResponseDto(string Reply, string? CropName, string Provider = "SmartFarm AI");
