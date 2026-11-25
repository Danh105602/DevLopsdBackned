namespace WebApplication1.DTOs.Weather;

public sealed class LocationSuggestionDto
{
    public string DisplayName { get; init; } = string.Empty;
    public double Latitude { get; init; }
    public double Longitude { get; init; }
    public string? PlaceId { get; init; }
}

public sealed class ReverseLocationDto
{
    public string Address { get; init; } = string.Empty;
    public string? PlaceId { get; init; }
}

public sealed class WeatherResponseDto
{
    public int FarmId { get; init; }
    public string FarmName { get; init; } = string.Empty;
    public string Location { get; init; } = string.Empty;
    public string Timezone { get; init; } = "Asia/Ho_Chi_Minh";
    public DateTime RetrievedAtUtc { get; init; }
    public WeatherCurrentDto Current { get; init; } = new();
    public List<WeatherForecastDayDto> Forecast { get; init; } = [];
    public List<WeatherAdvisoryDto> Advisories { get; init; } = [];
}

public sealed class WeatherCurrentDto
{
    public double TemperatureC { get; init; }
    public int HumidityPercent { get; init; }
    public double PrecipitationMm { get; init; }
    public int RainProbabilityPercent { get; init; }
    public double WindSpeedKmh { get; init; }
    public int WeatherCode { get; init; }
    public string Description { get; init; } = string.Empty;
}

public sealed class WeatherForecastDayDto
{
    public DateOnly Date { get; init; }
    public double MinimumTemperatureC { get; init; }
    public double MaximumTemperatureC { get; init; }
    public double PrecipitationMm { get; init; }
    public int RainProbabilityPercent { get; init; }
    public double MaximumWindSpeedKmh { get; init; }
    public int WeatherCode { get; init; }
    public string Description { get; init; } = string.Empty;
}

public sealed class WeatherAdvisoryDto
{
    public string Kind { get; init; } = string.Empty;
    public string Severity { get; init; } = "Info";
    public string Title { get; init; } = string.Empty;
    public string Message { get; init; } = string.Empty;
    public string Recommendation { get; init; } = string.Empty;
}
