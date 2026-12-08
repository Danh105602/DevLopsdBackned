namespace WebApplication1.DTOs.Fields;

public class FieldResponseDto
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public int FarmId { get; set; }
    public string SoilType { get; set; } = string.Empty;
    public double Area { get; set; }
    public string Description { get; set; } = string.Empty;
    public string? BoundaryGeoJson { get; set; }
    public FieldFarmDto? Farm { get; set; }
}

public class FieldFarmDto
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
}
