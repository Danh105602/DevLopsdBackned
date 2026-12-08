using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using WebApplication1.DTOs.Weather;

namespace WebApplication1.Services;

public interface IWeatherService
{
    Task<List<LocationSuggestionDto>> SearchLocationsAsync(string query, CancellationToken cancellationToken);
    Task<ReverseLocationDto?> ReverseGeocodeAsync(double latitude, double longitude, CancellationToken cancellationToken);
    Task<string?> ValidateFarmLocationAsync(string query, CancellationToken cancellationToken);
    Task<WeatherResponseDto?> GetFarmWeatherAsync(int farmId, string farmName, string location, double latitude, double longitude, CancellationToken cancellationToken);
}

public sealed class WeatherService : IWeatherService
{
    private readonly HttpClient _httpClient;
    private readonly IMemoryCache _cache;

    public WeatherService(HttpClient httpClient, IMemoryCache cache)
    {
        _httpClient = httpClient;
        _cache = cache;
    }

    public async Task<List<LocationSuggestionDto>> SearchLocationsAsync(string query, CancellationToken cancellationToken)
    {
        var normalized = query.Trim();
        if (normalized.Length < 2) return [];
        var cacheKey = $"weather-location-search:v2:{normalized.ToLowerInvariant()}";
        if (_cache.TryGetValue<List<LocationSuggestionDto>>(cacheKey, out var cached) && cached is not null) return cached;

        var suggestions = new List<LocationSuggestionDto>();

        // 1. Primary: OpenStreetMap Nominatim (supports Vietnamese streets, communes, wards, districts, provinces)
        try
        {
            var nominatimUrl = $"https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=vn&limit=6&accept-language=vi&q={Uri.EscapeDataString(normalized)}";
            using var nomResponse = await _httpClient.GetAsync(nominatimUrl, cancellationToken);
            if (nomResponse.IsSuccessStatusCode)
            {
                using var nomDoc = JsonDocument.Parse(await nomResponse.Content.ReadAsStringAsync(cancellationToken));
                if (nomDoc.RootElement.ValueKind == JsonValueKind.Array)
                {
                    foreach (var item in nomDoc.RootElement.EnumerateArray())
                    {
                        var displayName = item.TryGetProperty("display_name", out var dn) ? dn.GetString() : null;
                        var latStr = item.TryGetProperty("lat", out var latEl) ? latEl.GetString() : null;
                        var lonStr = item.TryGetProperty("lon", out var lonEl) ? lonEl.GetString() : null;
                        if (string.IsNullOrWhiteSpace(displayName) ||
                            !double.TryParse(latStr, NumberStyles.Float, CultureInfo.InvariantCulture, out var lat) ||
                            !double.TryParse(lonStr, NumberStyles.Float, CultureInfo.InvariantCulture, out var lon))
                        {
                            continue;
                        }

                        suggestions.Add(new LocationSuggestionDto
                        {
                            DisplayName = displayName,
                            Latitude = lat,
                            Longitude = lon,
                            PlaceId = item.TryGetProperty("place_id", out var pid) ? pid.ToString() : null
                        });
                    }
                }
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            // Fall through to Open-Meteo geocoding
        }

        // 2. Fallback / supplement: Open-Meteo geocoding (great for major cities/provinces or non-VN queries)
        if (suggestions.Count < 3)
        {
            try
            {
                var url = $"https://geocoding-api.open-meteo.com/v1/search?name={Uri.EscapeDataString(normalized)}&count=6&language=vi&format=json";
                using var response = await _httpClient.GetAsync(url, cancellationToken);
                if (response.IsSuccessStatusCode)
                {
                    using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken));
                    if (document.RootElement.TryGetProperty("results", out var results) && results.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var item in results.EnumerateArray())
                        {
                            var name = item.TryGetProperty("name", out var nameElement) ? nameElement.GetString() : null;
                            if (string.IsNullOrWhiteSpace(name)) continue;
                            var parts = new List<string> { name };
                            AddPart(item, "admin1", parts);
                            AddPart(item, "country", parts);
                            var display = string.Join(", ", parts.Distinct(StringComparer.OrdinalIgnoreCase));
                            var lat = item.GetProperty("latitude").GetDouble();
                            var lon = item.GetProperty("longitude").GetDouble();
                            if (suggestions.Any(s =>
                                string.Equals(s.DisplayName, display, StringComparison.OrdinalIgnoreCase) ||
                                (Math.Abs(s.Latitude - lat) < 0.01 && Math.Abs(s.Longitude - lon) < 0.01)))
                            {
                                continue;
                            }
                            suggestions.Add(new LocationSuggestionDto
                            {
                                DisplayName = display,
                                Latitude = lat,
                                Longitude = lon,
                                PlaceId = item.TryGetProperty("id", out var placeId) ? placeId.ToString() : null
                            });
                        }
                    }
                }
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
            {
                if (suggestions.Count == 0) throw;
            }
        }

        var finalList = suggestions.Take(7).ToList();
        if (finalList.Count > 0)
        {
            _cache.Set(cacheKey, finalList, TimeSpan.FromHours(12));
        }
        return finalList;
    }

    public async Task<ReverseLocationDto?> ReverseGeocodeAsync(double latitude, double longitude, CancellationToken cancellationToken)
    {
        var url = $"https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=vi&lat={latitude.ToString(CultureInfo.InvariantCulture)}&lon={longitude.ToString(CultureInfo.InvariantCulture)}";
        using var response = await _httpClient.GetAsync(url, cancellationToken);
        response.EnsureSuccessStatusCode();
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken));
        var root = document.RootElement;
        var address = root.TryGetProperty("display_name", out var displayName) ? displayName.GetString() : null;
        if (string.IsNullOrWhiteSpace(address)) return null;
        var placeId = root.TryGetProperty("place_id", out var id) ? id.ToString() : null;
        return new ReverseLocationDto { Address = address, PlaceId = placeId };
    }

    public async Task<string?> ValidateFarmLocationAsync(string query, CancellationToken cancellationToken)
    {
        var matches = await SearchLocationsAsync(query, cancellationToken);
        return matches.FirstOrDefault()?.DisplayName;
    }

    public async Task<WeatherResponseDto?> GetFarmWeatherAsync(int farmId, string farmName, string location, double latitude, double longitude, CancellationToken cancellationToken)
    {
        var keyCoords = $"{latitude.ToString("F2", CultureInfo.InvariantCulture)}:{longitude.ToString("F2", CultureInfo.InvariantCulture)}";
        var cacheKey = $"weather:{keyCoords}";
        var staleKey = $"weather-stale:{keyCoords}";
        if (!_cache.TryGetValue<WeatherPayload>(cacheKey, out var payload) || payload is null)
        {
            try
            {
                payload = await FetchForecastWithFallbackAsync(latitude, longitude, cancellationToken);
                _cache.Set(cacheKey, payload, TimeSpan.FromMinutes(30));
                _cache.Set(staleKey, payload, TimeSpan.FromHours(24));
            }
            catch when (_cache.TryGetValue<WeatherPayload>(staleKey, out var stale) && stale is not null)
            {
                payload = stale;
            }
        }

        return new WeatherResponseDto
        {
            FarmId = farmId,
            FarmName = farmName,
            Location = location,
            Timezone = payload.Timezone,
            RetrievedAtUtc = payload.RetrievedAtUtc,
            Current = payload.Current,
            Forecast = payload.Forecast,
            Advisories = BuildAdvisories(payload.Current, payload.Forecast)
        };
    }

    private async Task<WeatherPayload> FetchForecastWithFallbackAsync(double latitude, double longitude, CancellationToken cancellationToken)
    {
        // Primary: MET Norway Locationforecast (free, reliable on shared cloud IPs like Render)
        try
        {
            return await FetchMetNorwayForecastAsync(latitude, longitude, cancellationToken);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException)
        {
            // Fallback: Open-Meteo
        }

        return await FetchOpenMeteoForecastAsync(latitude, longitude, cancellationToken);
    }

    private async Task<WeatherPayload> FetchMetNorwayForecastAsync(double latitude, double longitude, CancellationToken cancellationToken)
    {
        var url = $"https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={latitude.ToString("F4", CultureInfo.InvariantCulture)}&lon={longitude.ToString("F4", CultureInfo.InvariantCulture)}";
        using var response = await _httpClient.GetAsync(url, cancellationToken);
        response.EnsureSuccessStatusCode();
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken));

        var series = document.RootElement.GetProperty("properties").GetProperty("timeseries");
        if (series.GetArrayLength() == 0)
            throw new JsonException("MET Norway returned empty timeseries.");

        var offsetHours = Math.Clamp((int)Math.Round(longitude / 15.0), -12, 14);
        var tzOffset = TimeSpan.FromHours(offsetHours);
        var timezoneLabel = offsetHours == 7 ? "Asia/Ho_Chi_Minh" : $"UTC{(offsetHours >= 0 ? "+" : "")}{offsetHours}";

        var first = series[0];
        var firstData = first.GetProperty("data");
        var firstInstant = firstData.GetProperty("instant").GetProperty("details");
        var firstSymbol = ExtractMetSymbol(firstData);
        var firstCode = MapMetSymbolToWmo(firstSymbol);
        var firstPrecip = ExtractMetPrecip(firstData, prefer1h: true);

        var dayBuckets = new SortedDictionary<DateOnly, MetDayAccumulator>();
        foreach (var entry in series.EnumerateArray())
        {
            if (!DateTimeOffset.TryParse(entry.GetProperty("time").GetString(), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var utcTime))
                continue;
            var localDate = DateOnly.FromDateTime(utcTime.ToOffset(tzOffset).DateTime);
            if (!dayBuckets.TryGetValue(localDate, out var acc))
            {
                if (dayBuckets.Count >= 7) continue;
                acc = new MetDayAccumulator();
                dayBuckets[localDate] = acc;
            }

            var data = entry.GetProperty("data");
            var details = data.GetProperty("instant").GetProperty("details");
            var temp = OptionalNumber(details, "air_temperature");
            var windKmh = OptionalNumber(details, "wind_speed") * 3.6;
            var symbol = ExtractMetSymbol(data);
            var code = MapMetSymbolToWmo(symbol);
            var precip = ExtractMetPrecip(data, prefer1h: true);

            acc.Add(temp, windKmh, precip, code, symbol);
        }

        var forecast = new List<WeatherForecastDayDto>();
        foreach (var (date, acc) in dayBuckets)
        {
            var repCode = acc.RepresentativeCode;
            forecast.Add(new WeatherForecastDayDto
            {
                Date = date,
                MinimumTemperatureC = Math.Round(acc.MinTemp, 1),
                MaximumTemperatureC = Math.Round(acc.MaxTemp, 1),
                PrecipitationMm = Math.Round(acc.TotalPrecipMm, 1),
                RainProbabilityPercent = acc.RainProbabilityPercent,
                MaximumWindSpeedKmh = Math.Round(acc.MaxWindKmh, 1),
                WeatherCode = repCode,
                Description = Describe(repCode)
            });
        }

        var todayRainProb = forecast.FirstOrDefault()?.RainProbabilityPercent ?? EstimateRainProbability(firstSymbol, firstPrecip);

        return new WeatherPayload
        {
            Timezone = timezoneLabel,
            RetrievedAtUtc = DateTime.UtcNow,
            Current = new WeatherCurrentDto
            {
                TemperatureC = Math.Round(OptionalNumber(firstInstant, "air_temperature"), 1),
                HumidityPercent = (int)Math.Round(OptionalNumber(firstInstant, "relative_humidity")),
                PrecipitationMm = Math.Round(firstPrecip, 1),
                RainProbabilityPercent = todayRainProb,
                WindSpeedKmh = Math.Round(OptionalNumber(firstInstant, "wind_speed") * 3.6, 1),
                WeatherCode = firstCode,
                Description = Describe(firstCode)
            },
            Forecast = forecast
        };
    }

    private static string ExtractMetSymbol(JsonElement data)
    {
        foreach (var horizon in new[] { "next_1_hours", "next_6_hours", "next_12_hours" })
        {
            if (data.TryGetProperty(horizon, out var block) &&
                block.TryGetProperty("summary", out var summary) &&
                summary.TryGetProperty("symbol_code", out var sym) &&
                sym.ValueKind == JsonValueKind.String)
            {
                return sym.GetString() ?? string.Empty;
            }
        }
        return string.Empty;
    }

    private static double ExtractMetPrecip(JsonElement data, bool prefer1h)
    {
        var horizons = prefer1h ? new[] { "next_1_hours", "next_6_hours" } : new[] { "next_6_hours", "next_1_hours" };
        foreach (var horizon in horizons)
        {
            if (data.TryGetProperty(horizon, out var block) &&
                block.TryGetProperty("details", out var details) &&
                details.TryGetProperty("precipitation_amount", out var p) &&
                p.ValueKind == JsonValueKind.Number)
            {
                return p.GetDouble();
            }
        }
        return 0;
    }

    private static int MapMetSymbolToWmo(string symbol)
    {
        var s = symbol.ToLowerInvariant();
        if (s.Contains("thunder")) return 95;
        if (s.Contains("snow") || s.Contains("sleet")) return 71;
        if (s.Contains("heavyrainshowers") || s.Contains("rainshowers")) return 80;
        if (s.Contains("heavyrain")) return 65;
        if (s.Contains("lightrain")) return 51;
        if (s.Contains("rain")) return 61;
        if (s.Contains("fog")) return 45;
        if (s.StartsWith("cloudy")) return 3;
        if (s.StartsWith("partlycloudy")) return 2;
        if (s.StartsWith("fair")) return 1;
        if (s.StartsWith("clearsky")) return 0;
        return 2;
    }

    private static int EstimateRainProbability(string symbol, double precipMm)
    {
        var s = symbol.ToLowerInvariant();
        if (precipMm >= 5 || s.Contains("heavyrain") || s.Contains("thunder")) return 90;
        if (precipMm >= 1 || s.Contains("rain")) return 75;
        if (precipMm > 0 || s.Contains("lightrain") || s.Contains("sleet")) return 55;
        if (s.StartsWith("cloudy")) return 25;
        if (s.StartsWith("partlycloudy")) return 15;
        return 5;
    }

    private static double OptionalNumber(JsonElement obj, string prop) =>
        obj.TryGetProperty(prop, out var el) && el.ValueKind == JsonValueKind.Number ? el.GetDouble() : 0;

    private static void AddPart(JsonElement item, string propertyName, List<string> parts)
    {
        if (item.TryGetProperty(propertyName, out var element) && element.ValueKind == JsonValueKind.String)
        {
            var value = element.GetString();
            if (!string.IsNullOrWhiteSpace(value)) parts.Add(value);
        }
    }

    private async Task<WeatherPayload> FetchOpenMeteoForecastAsync(double latitude, double longitude, CancellationToken cancellationToken)
    {
        var url = $"https://api.open-meteo.com/v1/forecast?latitude={latitude.ToString(CultureInfo.InvariantCulture)}&longitude={longitude.ToString(CultureInfo.InvariantCulture)}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max&forecast_days=7&timezone=auto";
        using var response = await _httpClient.GetAsync(url, cancellationToken);
        response.EnsureSuccessStatusCode();
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken));
        var root = document.RootElement;
        var current = root.GetProperty("current");
        var daily = root.GetProperty("daily");
        var dates = daily.GetProperty("time");
        var weatherCodes = daily.GetProperty("weather_code");
        var maxTemps = daily.GetProperty("temperature_2m_max");
        var minTemps = daily.GetProperty("temperature_2m_min");
        var rainSums = daily.GetProperty("precipitation_sum");
        var rainProbabilities = daily.GetProperty("precipitation_probability_max");
        var maxWinds = daily.GetProperty("wind_speed_10m_max");
        var forecast = new List<WeatherForecastDayDto>();

        for (var i = 0; i < dates.GetArrayLength(); i++)
        {
            var code = Integer(weatherCodes[i]);
            forecast.Add(new WeatherForecastDayDto
            {
                Date = DateOnly.Parse(dates[i].GetString()!, CultureInfo.InvariantCulture),
                MinimumTemperatureC = Number(minTemps[i]),
                MaximumTemperatureC = Number(maxTemps[i]),
                PrecipitationMm = Number(rainSums[i]),
                RainProbabilityPercent = Integer(rainProbabilities[i]),
                MaximumWindSpeedKmh = Number(maxWinds[i]),
                WeatherCode = code,
                Description = Describe(code)
            });
        }

        var currentCode = Integer(current.GetProperty("weather_code"));
        var todayProbability = forecast.FirstOrDefault()?.RainProbabilityPercent ?? 0;
        return new WeatherPayload
        {
            Timezone = root.TryGetProperty("timezone", out var timezone) ? timezone.GetString() ?? "Asia/Ho_Chi_Minh" : "Asia/Ho_Chi_Minh",
            RetrievedAtUtc = DateTime.UtcNow,
            Current = new WeatherCurrentDto
            {
                TemperatureC = Number(current.GetProperty("temperature_2m")),
                HumidityPercent = Integer(current.GetProperty("relative_humidity_2m")),
                PrecipitationMm = Number(current.GetProperty("precipitation")),
                RainProbabilityPercent = todayProbability,
                WindSpeedKmh = Number(current.GetProperty("wind_speed_10m")),
                WeatherCode = currentCode,
                Description = Describe(currentCode)
            },
            Forecast = forecast
        };
    }

    private sealed class MetDayAccumulator
    {
        public double MinTemp { get; private set; } = double.MaxValue;
        public double MaxTemp { get; private set; } = double.MinValue;
        public double MaxWindKmh { get; private set; }
        public double TotalPrecipMm { get; private set; }
        public int RainProbabilityPercent { get; private set; }
        public int RepresentativeCode { get; private set; } = 2;
        private int _severityRank = -1;

        public void Add(double temp, double windKmh, double precipMm, int code, string symbol)
        {
            if (temp < MinTemp) MinTemp = temp;
            if (temp > MaxTemp) MaxTemp = temp;
            if (windKmh > MaxWindKmh) MaxWindKmh = windKmh;
            TotalPrecipMm += Math.Max(0, precipMm);
            var prob = EstimateRainProbability(symbol, precipMm);
            if (prob > RainProbabilityPercent) RainProbabilityPercent = prob;

            var rank = code switch
            {
                >= 95 => 6,
                >= 80 => 5,
                >= 61 => 4,
                >= 51 => 3,
                45 or 48 => 2,
                3 => 1,
                _ => 0
            };
            if (rank > _severityRank)
            {
                _severityRank = rank;
                RepresentativeCode = code;
            }
        }
    }

    private static List<WeatherAdvisoryDto> BuildAdvisories(WeatherCurrentDto current, List<WeatherForecastDayDto> forecast)
    {
        var advisories = new List<WeatherAdvisoryDto>();
        if (forecast.Any(day => day.PrecipitationMm >= 30 || (day.RainProbabilityPercent >= 80 && day.PrecipitationMm >= 15)))
            advisories.Add(new() { Kind = "HeavyRain", Severity = "Warning", Title = "Mưa lớn trong dự báo", Message = "Dự báo có ngày mưa lớn trong những ngày tới.", Recommendation = "Kiểm tra rãnh thoát nước và khu vực dễ đọng nước tại trang trại." });
        if (current.TemperatureC >= 35 || forecast.Any(day => day.MaximumTemperatureC >= 38))
            advisories.Add(new() { Kind = "HighTemperature", Severity = "Warning", Title = "Nhiệt độ cao", Message = "Nhiệt độ hiện tại hoặc dự báo có thể lên mức cao.", Recommendation = "Theo dõi độ ẩm đất và tình trạng cây; điều chỉnh lịch tưới theo nhu cầu thực tế." });
        if (current.HumidityPercent >= 85)
            advisories.Add(new() { Kind = "HighHumidity", Severity = "Info", Title = "Độ ẩm không khí cao", Message = "Độ ẩm không khí hiện tại đang cao.", Recommendation = "Tăng cường kiểm tra lá và thân để phát hiện sớm dấu hiệu nấm bệnh." });
        if (current.WindSpeedKmh >= 35 || forecast.Any(day => day.MaximumWindSpeedKmh >= 40))
            advisories.Add(new() { Kind = "StrongWind", Severity = "Warning", Title = "Gió mạnh", Message = "Gió hiện tại hoặc dự báo có thể ảnh hưởng đến hoạt động ngoài đồng.", Recommendation = "Cân nhắc hoãn phun thuốc khi gió mạnh và bảo đảm an toàn tại khu vực làm việc." });
        if (forecast.Take(3).Count() == 3 && forecast.Take(3).All(day => day.PrecipitationMm < 1))
            advisories.Add(new() { Kind = "DrySpell", Severity = "Info", Title = "Có thể khô hạn", Message = "Dự báo ba ngày tới ít mưa.", Recommendation = "Theo dõi độ ẩm đất và nhu cầu nước của cây trồng." });
        return advisories;
    }

    private static double Number(JsonElement element) => element.ValueKind == JsonValueKind.Number ? element.GetDouble() : 0;
    private static int Integer(JsonElement element) => element.ValueKind == JsonValueKind.Number ? element.GetInt32() : 0;

    private static string Describe(int code) => code switch
    {
        0 => "Trời quang",
        1 => "Ít mây",
        2 => "Có mây rải rác",
        3 => "Nhiều mây",
        45 or 48 => "Có sương mù",
        51 or 53 or 55 => "Mưa phùn",
        56 or 57 => "Mưa phùn đóng băng",
        61 or 63 or 65 => "Có mưa",
        66 or 67 => "Mưa đóng băng",
        71 or 73 or 75 or 77 => "Có tuyết",
        80 or 81 or 82 => "Mưa rào",
        85 or 86 => "Mưa tuyết",
        95 or 96 or 99 => "Dông",
        _ => "Chưa có mô tả"
    };

    private sealed class WeatherPayload
    {
        public string Timezone { get; init; } = "Asia/Ho_Chi_Minh";
        public DateTime RetrievedAtUtc { get; init; }
        public WeatherCurrentDto Current { get; init; } = new();
        public List<WeatherForecastDayDto> Forecast { get; init; } = [];
    }

    private sealed record GeoCoordinates(double Latitude, double Longitude);
}
