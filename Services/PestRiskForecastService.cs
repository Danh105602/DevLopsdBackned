using System.Globalization;
using System.Text;
using Microsoft.EntityFrameworkCore;
using WebApplication1.Data;
using WebApplication1.DTOs.Weather;
using WebApplication1.Models;

namespace WebApplication1.Services;

public sealed record PestRiskSignals(
    string CropName,
    double? AvgTempC,
    double? AvgAirHumidity,
    double? AvgSoilMoisture,
    int? MaxRainProbNext3Days,
    int ActiveOpenIncidents,
    int ActiveCriticalIncidents,
    int PastFieldIncidents,
    int? DaysSincePlanting,
    int? CropGrowthDays);

public sealed record PestRiskEvaluation(
    int RiskScore,
    string RiskLevel,
    string Summary,
    List<string> TopThreats,
    List<string> ActionChecklist);

public sealed record PlantingPestRiskDto(
    int PlantingId,
    int FarmId,
    string FarmName,
    int FieldId,
    string FieldName,
    int CropId,
    string CropName,
    DateTime PlantingDate,
    int RiskScore,
    string RiskLevel,
    string Summary,
    List<string> TopThreats,
    List<string> ActionChecklist,
    double? TemperatureC,
    double? AirHumidityPercent,
    double? SoilMoisturePercent,
    int? RainProbabilityPercent,
    int ActiveIncidentCount,
    DateTime? ActivePhiUntil,
    int? PhiDaysRemaining,
    List<string> DataSources);

public sealed record PestIpmCatalogItemDto(
    string Name,
    string Category,
    string IncidentType,
    string[] Crops,
    string FavorableWeather,
    string Symptoms,
    string EconomicThreshold,
    string Prevention,
    string[] IpmSteps,
    int TypicalPhiDays);

public interface IPestRiskForecastService
{
    Task<List<PlantingPestRiskDto>> GetRiskForecastAsync(int? ownerId, bool isAdmin, CancellationToken cancellationToken = default);
    IReadOnlyList<PestIpmCatalogItemDto> GetIpmLibrary(string? search, string? category);
}

public sealed class PestRiskForecastService : IPestRiskForecastService
{
    private readonly AppDbContext _db;
    private readonly IWeatherService _weather;

    public PestRiskForecastService(AppDbContext db, IWeatherService weather)
    {
        _db = db;
        _weather = weather;
    }

    public async Task<List<PlantingPestRiskDto>> GetRiskForecastAsync(int? ownerId, bool isAdmin, CancellationToken cancellationToken = default)
    {
        var plantingsQuery = _db.Plantings.AsNoTracking()
            .Include(p => p.Crop)
            .Include(p => p.Field)
            .ThenInclude(f => f!.Farm)
            .Where(p => p.Status == "Growing");

        if (!isAdmin && ownerId.HasValue)
            plantingsQuery = plantingsQuery.Where(p => p.Field!.Farm!.OwnerId == ownerId.Value);

        var plantings = await plantingsQuery
            .OrderByDescending(p => p.PlantingDate)
            .Take(40)
            .ToListAsync(cancellationToken);

        if (plantings.Count == 0)
            return [];

        var fieldIds = plantings.Select(p => p.FieldId).Distinct().ToList();
        var plantingIds = plantings.Select(p => p.Id).ToList();
        var sinceUtc = DateTime.UtcNow.AddHours(-24);
        var todayUtc = DateTime.UtcNow.Date;

        // Latest 24h IoT readings grouped by field
        var recentReadings = await _db.SensorReadings.AsNoTracking()
            .Where(r => fieldIds.Contains(r.SensorDevice!.FieldId) && r.MeasuredAtUtc >= sinceUtc)
            .Select(r => new
            {
                r.SensorDevice!.FieldId,
                r.TemperatureC,
                r.AirHumidityPercent,
                r.SoilMoisturePercent
            })
            .ToListAsync(cancellationToken);

        var fieldIoT = recentReadings
            .GroupBy(r => r.FieldId)
            .ToDictionary(
                g => g.Key,
                g => new
                {
                    Temp = g.Where(x => x.TemperatureC.HasValue).Select(x => (double)x.TemperatureC!.Value).DefaultIfEmpty().Average(),
                    HasTemp = g.Any(x => x.TemperatureC.HasValue),
                    Hum = g.Where(x => x.AirHumidityPercent.HasValue).Select(x => (double)x.AirHumidityPercent!.Value).DefaultIfEmpty().Average(),
                    HasHum = g.Any(x => x.AirHumidityPercent.HasValue),
                    Soil = g.Where(x => x.SoilMoisturePercent.HasValue).Select(x => (double)x.SoilMoisturePercent!.Value).DefaultIfEmpty().Average(),
                    HasSoil = g.Any(x => x.SoilMoisturePercent.HasValue)
                });

        // Incidents & treatments on these fields/plantings
        var incidents = await _db.PestIncidents.AsNoTracking()
            .Include(i => i.Treatments)
            .Where(i => fieldIds.Contains(i.Planting!.FieldId))
            .Select(i => new
            {
                i.Id,
                i.PlantingId,
                FieldId = i.Planting!.FieldId,
                i.Status,
                i.Severity,
                Treatments = i.Treatments
                    .Where(t => t.PreHarvestIntervalDays.HasValue && t.PreHarvestIntervalDays.Value > 0)
                    .Select(t => new { t.TreatmentDate, Phi = t.PreHarvestIntervalDays!.Value })
                    .ToList()
            })
            .ToListAsync(cancellationToken);

        // Fetch weather once per distinct farm (with coordinates)
        var farmWeather = new Dictionary<int, WeatherResponseDto?>();
        var farms = plantings
            .Select(p => p.Field?.Farm)
            .Where(f => f is not null)
            .GroupBy(f => f!.Id)
            .Select(g => g.First()!)
            .ToList();

        foreach (var farm in farms)
        {
            if (farm.Latitude is null || farm.Longitude is null)
            {
                farmWeather[farm.Id] = null;
                continue;
            }

            try
            {
                farmWeather[farm.Id] = await _weather.GetFarmWeatherAsync(
                    farm.Id,
                    farm.Name,
                    string.IsNullOrWhiteSpace(farm.Address) ? farm.Location : farm.Address,
                    farm.Latitude.Value,
                    farm.Longitude.Value,
                    cancellationToken);
            }
            catch
            {
                farmWeather[farm.Id] = null;
            }
        }

        var results = new List<PlantingPestRiskDto>();

        foreach (var planting in plantings)
        {
            var field = planting.Field;
            var farm = field?.Farm;
            if (field is null || farm is null) continue;

            var sources = new List<string>();
            double? temp = null;
            double? airHum = null;
            double? soil = null;
            int? maxRain = null;

            if (fieldIoT.TryGetValue(field.Id, out var iot))
            {
                if (iot.HasTemp) temp = Math.Round(iot.Temp, 1);
                if (iot.HasHum) airHum = Math.Round(iot.Hum, 1);
                if (iot.HasSoil) soil = Math.Round(iot.Soil, 1);
                if (iot.HasTemp || iot.HasHum || iot.HasSoil)
                    sources.Add("IoT 24h");
            }

            if (farmWeather.TryGetValue(farm.Id, out var weather) && weather is not null)
            {
                sources.Add("Thời tiết");
                temp ??= Math.Round(weather.Current.TemperatureC, 1);
                airHum ??= weather.Current.HumidityPercent;
                var forecastRain = weather.Forecast.Take(3).Select(d => d.RainProbabilityPercent).DefaultIfEmpty(0).Max();
                maxRain = Math.Max(weather.Current.RainProbabilityPercent, forecastRain);
            }

            var plantingIncidents = incidents.Where(i => i.PlantingId == planting.Id).ToList();
            var activeIncidents = plantingIncidents.Where(i => i.Status != PestIncidentStatuses.Resolved).ToList();
            var criticalCount = activeIncidents.Count(i => i.Severity == PestIncidentSeverities.Critical || i.Severity == PestIncidentSeverities.High);
            var pastFieldCount = incidents.Count(i => i.FieldId == field.Id && i.PlantingId != planting.Id);
            if (plantingIncidents.Count > 0 || pastFieldCount > 0)
                sources.Add("Lịch sử ruộng");

            DateTime? activePhiUntil = plantingIncidents
                .SelectMany(i => i.Treatments)
                .Select(t => t.TreatmentDate.Date.AddDays(t.Phi))
                .Where(d => d >= todayUtc)
                .OrderByDescending(d => d)
                .Cast<DateTime?>()
                .FirstOrDefault();

            int? phiDaysRemaining = activePhiUntil.HasValue
                ? Math.Max(0, (activePhiUntil.Value.Date - todayUtc).Days)
                : null;

            var daysSincePlanting = Math.Max(0, (todayUtc - planting.PlantingDate.Date).Days);
            var eval = EvaluateRisk(new PestRiskSignals(
                planting.Crop?.Name ?? "Cây trồng",
                temp,
                airHum,
                soil,
                maxRain,
                activeIncidents.Count,
                criticalCount,
                pastFieldCount,
                daysSincePlanting,
                planting.Crop?.GrowthDays));

            results.Add(new PlantingPestRiskDto(
                planting.Id,
                farm.Id,
                farm.Name,
                field.Id,
                field.Name,
                planting.CropId,
                planting.Crop?.Name ?? $"Crop #{planting.CropId}",
                planting.PlantingDate,
                eval.RiskScore,
                eval.RiskLevel,
                eval.Summary,
                eval.TopThreats,
                eval.ActionChecklist,
                temp,
                airHum,
                soil,
                maxRain,
                activeIncidents.Count,
                activePhiUntil,
                phiDaysRemaining,
                sources));
        }

        return results
            .OrderByDescending(r => r.RiskScore)
            .ThenByDescending(r => r.ActiveIncidentCount)
            .ToList();
    }

    public static PestRiskEvaluation EvaluateRisk(PestRiskSignals s)
    {
        var score = 15; // baseline field monitoring score
        var threats = new List<string>();
        var actions = new List<string>();

        // 1. Active unresolved outbreaks on this planting
        if (s.ActiveCriticalIncidents > 0)
        {
            score += 45;
            threats.Add($"Đang có {s.ActiveCriticalIncidents} ổ dịch mức Cao/Nghiêm trọng chưa kiểm soát");
            actions.Add("Kiểm tra ổ dịch ngay hôm nay, khoanh vùng lá/cây bị hại và cập nhật nhật ký kiểm tra.");
        }
        else if (s.ActiveOpenIncidents > 0)
        {
            score += 25;
            threats.Add($"Đang có {s.ActiveOpenIncidents} sự cố sâu bệnh đang theo dõi");
            actions.Add("Thăm lại vùng đã phát hiện bệnh sau 2–3 ngày xử lý để xác nhận bệnh đã dừng lan.");
        }

        // 2. Fungal & bacterial risk (high humidity + rain + mild temp)
        var humidRisk = (s.AvgAirHumidity ?? 0) >= 82;
        var rainRisk = (s.MaxRainProbNext3Days ?? 0) >= 65;
        var mildTemp = s.AvgTempC is >= 18 and <= 30;

        if (humidRisk && (rainRisk || mildTemp))
        {
            score += 30;
            threats.Add("Nguy cơ nấm bệnh (Đạo ôn, Phấn trắng, Sương mai, Thán thư) do ẩm cao kéo dài");
            actions.Add("Tạo độ thông thoáng tán cây, tránh tưới phun lên lá vào chiều tối và khơi rãnh thoát nước.");
        }
        else if (rainRisk)
        {
            score += 18;
            threats.Add($"Dự báo mưa cao ({s.MaxRainProbNext3Days}%) — dễ phát sinh nấm lá & thối nhũn");
            actions.Add("Kiểm tra rãnh thoát nước trước mưa; tránh phun thuốc ngay trước lúc trời sắp mưa.");
        }

        // 3. Hot & dry risk -> sucking pests (thrips, mites, aphids)
        if (s.AvgTempC is >= 32 && (s.AvgAirHumidity ?? 100) <= 60)
        {
            score += 25;
            threats.Add("Thời tiết nóng khô — thuận lợi cho Bọ trĩ, Nhện đỏ và Rầy chích hút");
            actions.Add("Lật mặt dưới lá non kiểm tra bọ trĩ/nhện đỏ vào sáng sớm; giữ đủ ẩm đất và đặt bẫy dính vàng.");
        }

        // 4. Waterlogged soil -> root rot / wilt
        if (s.AvgSoilMoisture is >= 80)
        {
            score += 20;
            threats.Add($"Độ ẩm đất cao ({s.AvgSoilMoisture:0.#}%) — cảnh báo thối rễ & héo xanh vi khuẩn");
            actions.Add("Tạm ngưng tưới nước, kiểm tra thoát nước gốc cây và bổ sung nấm đối kháng Trichoderma.");
        }

        // 5. Historical recurrence on this field
        if (s.PastFieldIncidents >= 2)
        {
            score += 10;
            threats.Add($"Thửa ruộng từng ghi nhận {s.PastFieldIncidents} sự cố ở các vụ trước");
            actions.Add("Tăng cường thăm đồng 2 lần/tuần và thu gom sạch tàn dư thực vật quanh bờ ruộng.");
        }

        // 6. Sensitive young stage
        if (s.DaysSincePlanting is >= 0 and <= 21)
        {
            score += 5;
            actions.Add("Cây đang ở giai đoạn non nhạy cảm — ưu tiên biện pháp sinh học và kiểm tra chồi non.");
        }

        score = Math.Clamp(score, 0, 100);

        if (threats.Count == 0)
            threats.Add("Chưa phát hiện yếu tố thời tiết/IoT bất lợi cho bùng phát dịch hại.");

        if (actions.Count == 0)
            actions.Add("Duy trì lịch thăm đồng định kỳ 3–5 ngày/lần và giữ vệ sinh đồng ruộng.");

        var level = score >= 75 ? "Critical" : score >= 55 ? "High" : score >= 35 ? "Medium" : "Low";
        var summary = level switch
        {
            "Critical" => "Báo động đỏ: cần thăm đồng và xử lý ngay trong hôm nay để tránh lan rộng.",
            "High" => "Nguy cơ cao: điều kiện thuận lợi cho sâu bệnh phát sinh, nên kiểm tra sớm 24–48h tới.",
            "Medium" => "Cần chú ý theo dõi định kỳ và chủ động biện pháp phòng ngừa canh tác.",
            _ => "Ổn định: duy trì chế độ chăm sóc và thăm đồng bình thường."
        };

        return new PestRiskEvaluation(score, level, summary, threats, actions);
    }

    public IReadOnlyList<PestIpmCatalogItemDto> GetIpmLibrary(string? search, string? category)
    {
        var items = IpmHandbook.AsEnumerable();
        if (!string.IsNullOrWhiteSpace(category))
            items = items.Where(x => string.Equals(x.Category, category, StringComparison.OrdinalIgnoreCase));

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = FoldVietnamese(search);
            items = items.Where(x =>
                FoldVietnamese(x.Name).Contains(term, StringComparison.Ordinal) ||
                FoldVietnamese(x.Symptoms).Contains(term, StringComparison.Ordinal) ||
                FoldVietnamese(x.FavorableWeather).Contains(term, StringComparison.Ordinal) ||
                x.Crops.Any(c => FoldVietnamese(c).Contains(term, StringComparison.Ordinal)));
        }

        return items.ToList();
    }

    private static string FoldVietnamese(string input)
    {
        var decomposed = input.Trim().ToLowerInvariant().Replace('đ', 'd').Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(decomposed.Length);
        foreach (var ch in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(ch) != UnicodeCategory.NonSpacingMark)
                sb.Append(ch);
        }
        return sb.ToString().Normalize(NormalizationForm.FormC);
    }

    private static readonly PestIpmCatalogItemDto[] IpmHandbook =
    [
        new(
            "Đạo ôn lá / cổ bông",
            "FungalDisease",
            PestIncidentTypes.Disease,
            ["Lúa"],
            "Trời âm u, sương mù nhiều, độ ẩm > 85%, nhiệt độ 20–28°C, bón thừa đạm.",
            "Vết bệnh hình thoi tâm xám tro, viền nâu trên lá; nặng gây cháy lá hoặc gãy cổ bông.",
            "Khi tỷ lệ lá bệnh đạt 5–10% hoặc chuẩn bị trỗ bông trong thời tiết ẩm lạnh.",
            "Không bón thừa đạm, giữ mực nước ruộng ổn định và chọn giống ít nhiễm.",
            [
                "1. Canh tác: Ngưng bón phân đạm ngay lập tức, giữ nước mặt ruộng 3–5 cm.",
                "2. Vệ sinh: Làm sạch cỏ dại bờ ruộng (ký chủ phụ của nấm).",
                "3. Sinh học: Bổ sung chế phẩm đối kháng tăng sức đề kháng giai đoạn đầu.",
                "4. Hóa học an toàn: Nếu vượt ngưỡng, tham khảo cán bộ BVTV thuốc đặc trị đạo ôn, phun sáng sớm hoặc chiều mát và tuân thủ thời gian cách ly."
            ],
            14),
        new(
            "Rầy nâu / Rầy lưng trắng",
            "Pest",
            PestIncidentTypes.Pest,
            ["Lúa", "Rau màu"],
            "Ẩm độ cao, nắng xen mưa rào, ruộng sạ dày rậm rạp.",
            "Côn trùng nhỏ tập trung sát gốc thân chích hút nhựa; nặng gây vàng khô từng chòm ('cháy rầy').",
            "Khi mật độ vượt 1.500–2.000 con/m² (khoảng 3–5 con/tép lúa) và rầy cám tuổi 2–3 rộ.",
            "Sạ thưa hợp lý, bảo vệ thiên địch (nhện, bọ rùa) và không phun thuốc phổ rộng quá sớm.",
            [
                "1. Canh tác: Tháo nước hoặc giữ mực nước vừa phải để dễ kiểm tra gốc lúa.",
                "2. Cơ học: Theo dõi bẫy đèn để xác định cao điểm rầy di trú.",
                "3. Sinh học: Bảo vệ thiên địch tự nhiên, dùng nấm xanh Metarhizium khi mật độ mới tăng.",
                "4. Hóa học an toàn: Chỉ phun khi vượt ngưỡng, rẽ hàng phun sát gốc, luân phiên hoạt chất tránh kháng thuốc."
            ],
            14),
        new(
            "Sâu ăn lá / Sâu cuốn lá",
            "Pest",
            PestIncidentTypes.Pest,
            ["Rau cải", "Cà chua", "Lúa", "Đậu"],
            "Mưa nắng xen kẽ, cây ra nhiều đọt và lá non.",
            "Lá bị ăn khuyết lỗ, gặm biểu bì trắng hoặc bị cuốn thành ống có phân sâu bên trong.",
            "Khi sâu non tuổi 1–2 xuất hiện nhiều (> 20% lá non bị hại trên rau hoặc > 20 con/m² trên lúa).",
            "Bắt sâu thủ công lúc sáng sớm, dùng lưới chắn côn trùng và giữ vệ sinh luống.",
            [
                "1. Cơ học: Kiểm tra mặt dưới lá sáng sớm, ngắt ổ trứng và bắt sâu lớn.",
                "2. Bẫy: Đặt bẫy pheromone hoặc bẫy đèn thu hút bướm trưởng thành.",
                "3. Sinh học: Ưu tiên chế phẩm vi khuẩn Bt (Bacillus thuringiensis) an toàn cho rau ăn lá.",
                "4. Hóa học an toàn: Chỉ dùng thuốc sinh học/ít độc khi mật độ cao, đảm bảo đủ ngày cách ly trước thu hoạch."
            ],
            7),
        new(
            "Bọ trĩ (Bù lạch)",
            "Pest",
            PestIncidentTypes.Pest,
            ["Ớt", "Dưa", "Hành", "Cà chua", "Hoa"],
            "Nắng nóng kéo dài (> 31°C), khô hanh, độ ẩm thấp < 60%.",
            "Đọt non xoăn, lá cong lên dạng thuyền, mặt dưới lá có ánh bạc hoặc vết cạo nâu li ti.",
            "Khi phát hiện 3–5 con/đọt non hoặc > 10% ngọn có dấu hiệu xoăn bạc màu.",
            "Tưới phun mưa giữ ẩm luống, phủ màng nông nghiệp phản quang và dọn cỏ ký chủ.",
            [
                "1. Canh tác: Giữ ẩm đất đều, tưới rửa tán nhẹ vào buổi sáng để giảm mật độ bọ trĩ.",
                "2. Cơ học: Treo bẫy dính màu xanh dương hoặc màu vàng ngang tầm ngọn cây.",
                "3. Sinh học: Phun dầu khoáng hoặc chế phẩm chiết xuất Neem vào chiều mát.",
                "4. Hóa học an toàn: Phun kỹ mặt dưới lá và ngọn non, bắt buộc luân phiên nhóm hoạt chất sau mỗi 2 lần phun."
            ],
            7),
        new(
            "Nhện đỏ",
            "Pest",
            PestIncidentTypes.Pest,
            ["Cà chua", "Ớt", "Dưa", "Cây ăn quả", "Hoa"],
            "Thời tiết khô nóng liên tục, ít mưa, vườn thiếu ẩm.",
            "Mặt trên lá xuất hiện chấm vàng li ti như bụi cám; mặt dưới có tơ mảnh và chấm đỏ di chuyển.",
            "Khi quan sát thấy > 5 cá thể/lá trên 15–20% số cây kiểm tra.",
            "Duy trì độ ẩm vườn, tránh bón thừa đạm và bảo vệ nhện bắt mồi thiên địch.",
            [
                "1. Canh tác: Tưới phun sương tạo ẩm tán vào buổi sáng nắng.",
                "2. Vệ sinh: Tỉa bỏ lá già bị nặng đem tiêu hủy xa vườn.",
                "3. Sinh học: Sử dụng dầu khoáng nông nghiệp hoặc chế phẩm thảo mộc phủ đều mặt dưới lá.",
                "4. Hóa học an toàn: Dùng thuốc đặc trị nhện (không dùng thuốc sâu phổ rộng dễ làm nhện bùng mạnh hơn)."
            ],
            7),
        new(
            "Bệnh phấn trắng",
            "FungalDisease",
            PestIncidentTypes.Disease,
            ["Dưa", "Bí", "Đậu", "Ớt", "Hoa hồng"],
            "Độ ẩm không khí cao ban đêm (> 80%), ngày nắng ấm, tán lá rậm thiếu nắng.",
            "Các đốm bột trắng như rắc phấn phủ trên mặt trên và dưới lá, lá vàng khô sớm.",
            "Ngay khi phát hiện những đốm phấn trắng đầu tiên trên 5% lá già.",
            "Trồng mật độ thoáng, tỉa lá gốc và tránh tưới ướt lá vào buổi tối.",
            [
                "1. Canh tác: Tỉa bỏ lá già rậm rạp sát gốc để gió và nắng lọt vào tán.",
                "2. Tưới tiêu: Chuyển sang tưới gốc vào buổi sáng, tuyệt đối không tưới phun chiều tối.",
                "3. Sinh học: Phun chế phẩm chứa nấm đối kháng hoặc dung dịch sinh học an toàn theo hướng dẫn.",
                "4. Hóa học an toàn: Tham khảo cán bộ BVTV thuốc trừ nấm chuyên biệt, luân phiên hoạt chất và tuân thủ PHI."
            ],
            7),
        new(
            "Bệnh thán thư (Thối quả / Đốm vòng)",
            "FungalDisease",
            PestIncidentTypes.Disease,
            ["Ớt", "Cà chua", "Xoài", "Cà phê", "Cây ăn quả"],
            "Mưa nhiều kéo dài, ẩm độ cao > 85%, gió tạt làm lây bào tử nấm.",
            "Vết lõm tròn đồng tâm màu nâu đen trên quả hoặc đốm cháy trên lá/cành non.",
            "Ngay khi thấy vết bệnh đầu tiên trên quả xanh hoặc chùm hoa trước đợt mưa.",
            "Thu gom ngay quả/lá bệnh tiêu hủy, dùng giống sạch bệnh và thoát nước tốt.",
            [
                "1. Vệ sinh ngay: Hái bỏ toàn bộ quả/lá có đốm lõm cho vào túi kín tiêu hủy (không vứt dưới gốc).",
                "2. Canh tác: Lên luống cao, phủ rơm/màng phủ tránh đất bắn lên quả khi mưa.",
                "3. Sinh học: Bổ sung chế phẩm Trichoderma/Bacillus tăng đề kháng vùng rễ và tán.",
                "4. Hóa học an toàn: Phun phòng trước đợt mưa kéo dài theo khuyến cáo kỹ thuật địa phương, giữ đủ ngày cách ly."
            ],
            10),
        new(
            "Bệnh sương mai / Mốc sương",
            "FungalDisease",
            PestIncidentTypes.Disease,
            ["Cà chua", "Khoai tây", "Dưa chuột", "Nho"],
            "Sương đêm dày, trời mát ẩm (16–24°C), mưa phùn nhiều ngày.",
            "Mảng xanh tái ướt nước trên mép lá rồi hóa nâu đen nhanh; mặt dưới có lớp mốc trắng mịn lúc sáng sớm.",
            "Cần xử lý khẩn cấp ngay khi phát hiện vết đầu tiên vì bệnh lan cực nhanh trong 48–72 giờ.",
            "Trồng thoáng, không tưới chiều tối, làm giàn cao cách mặt đất.",
            [
                "1. Khẩn cấp: Cắt tỉa ngay lá bệnh vào lúc trời khô ráo, không chạm tay ướt sang cây khỏe.",
                "2. Canh tác: Giảm tưới nước, mở thoáng nhà màng/tán cây để hạ độ ẩm nhanh.",
                "3. Dinh dưỡng: Hạn chế đạm, bổ sung Canxi và Kali giúp cứng thành tế bào.",
                "4. Hóa học an toàn: Liên hệ kỹ thuật viên BVTV chọn thuốc đặc trị nhóm nấm giả (Oomycetes) và tuân thủ PHI."
            ],
            10),
        new(
            "Bệnh héo xanh vi khuẩn",
            "BacterialDisease",
            PestIncidentTypes.Disease,
            ["Cà chua", "Ớt", "Khoai tây", "Lạc", "Gừng"],
            "Đất úng nước, pH đất thấp (chua), nhiệt độ cao 28–35°C.",
            "Cây héo rũ đột ngột buổi trưa khi lá vẫn còn xanh; cắt ngang gốc ngâm nước trong thấy dòng dịch sữa đục.",
            "Không có thuốc chữa khỏi cây đã héo — cần nhổ bỏ cách ly ngay khi phát hiện cây đầu tiên!",
            "Luân canh khác họ cây trồng, bón vôi nâng pH đất (6.0–6.8) và chống ngập úng.",
            [
                "1. Cách ly tức thì: Nhổ bỏ cả cây lẫn đất quanh rễ đem tiêu hủy, rắc vôi bột vào hố vừa nhổ.",
                "2. Ngăn lây lan: Khử trùng kéo/cuốc bằng cồn, không để nước tưới chảy tràn từ luống bệnh sang luống khỏe.",
                "3. Cải tạo đất: Kiểm tra pH đất, bón vôi nông nghiệp và tưới chế phẩm sinh học đối kháng vùng rễ các cây kế cận.",
                "4. Dài hạn: Luân canh sang lúa nước hoặc ngô/hành ở vụ tiếp theo để cắt nguồn vi khuẩn trong đất."
            ],
            0),
        new(
            "Thối rễ / Chết nhanh",
            "FungalDisease",
            PestIncidentTypes.Disease,
            ["Sầu riêng", "Tiêu", "Cà phê", "Cây có múi", "Rau màu"],
            "Mưa lớn kéo dài, độ ẩm đất > 80%, đất bí chặt kém thoát nước.",
            "Lá vàng dần từ gốc lên, cây chậm lớn, cổ rễ thâm nâu, vỏ rễ tuột khi nhổ kiểm tra.",
            "Khi độ ẩm đất bão hòa kéo dài hoặc cây bắt đầu vàng lá không hồi phục sau tưới.",
            "Xẻ rãnh thoát nước sâu, bón phân hữu cơ hoai mục ủ nấm Trichoderma định kỳ.",
            [
                "1. Thoát nước: Khơi thông rãnh thoát nước ngay, tạm dừng mọi lịch tưới tự động.",
                "2. Xới gốc nhẹ: Làm tơi lớp đất mặt giúp rễ hô hấp (tránh làm đứt rễ lớn).",
                "3. Sinh học: Tưới đẫm gốc chế phẩm Trichoderma + phân hữu cơ vi sinh sau khi đất ráo.",
                "4. Hóa học an toàn: Trường hợp nặng, tham khảo chuyên gia BVTV tưới thuốc nấm vùng rễ và theo dõi phục hồi."
            ],
            14),
        new(
            "Bệnh khảm lá / Xoăn đọt (Virus)",
            "ViralDisease",
            PestIncidentTypes.Disease,
            ["Ớt", "Cà chua", "Dưa", "Đu đủ", "Sắn"],
            "Có nhiều côn trùng môi giới (rệp muội, bọ phấn trắng, bọ trĩ) hoạt động.",
            "Lá loang lổ xanh vàng không đều, nhăn nheo, cây chùn ngọn và đậu quả kém.",
            "Bệnh virus không chữa được — cần loại bỏ cây nặng và chặn ngay côn trùng truyền bệnh.",
            "Dùng giống sạch bệnh, che lưới ngăn côn trùng giai đoạn vườn ươm và rửa tay/dụng cụ.",
            [
                "1. Loại bỏ nguồn bệnh: Nhổ bỏ sớm các cây bị nặng ở giai đoạn nhỏ để tránh lây cả ruộng.",
                "2. Chặn môi giới: Kiểm soát ngay bọ phấn trắng, rệp muội và bọ trĩ bằng bẫy dính vàng.",
                "3. Vệ sinh dụng cụ: Không hút thuốc lá rồi chạm vào cây; khử trùng kéo tỉa giữa các cây.",
                "4. Tăng sức cây: Bổ sung vi lượng cân đối cho các cây khỏe xung quanh."
            ],
            0),
        new(
            "Thiếu dinh dưỡng / Stress sinh lý",
            "Nutrition",
            PestIncidentTypes.Nutrition,
            ["Tất cả cây trồng"],
            "Đất quá chua/kiềm (pH lệch chuẩn), mưa rửa trôi phân hoặc tưới thiếu/thừa nước.",
            "Lá vàng đều (thiếu Đạm), cháy mép lá (thiếu Kali), vàng gân lá non (thiếu Sắt/Magie), không thấy côn trùng hay đốm nấm.",
            "Khi triệu chứng xuất hiện đồng loạt trên diện rộng theo vùng đất thay vì loang từ 1 ổ nhỏ.",
            "Kiểm tra độ pH đất định kỳ (5.8–6.8) để cây hấp thu tốt phân bón.",
            [
                "1. Kiểm tra pH & ẩm đất: Xem ngay biểu đồ cảm biến pH và độ ẩm đất trên SmartFarm.",
                "2. Phân biệt rõ: Đảm bảo không nhầm với bệnh virus hoặc thối rễ trước khi bón phân.",
                "3. Điều chỉnh đất: Bón vôi nếu pH < 5.5 hoặc tăng hữu cơ hoai mục để giữ dinh dưỡng.",
                "4. Bổ sung cân đối: Bón bổ sung đúng nguyên tố thiếu theo liều khuyến cáo cho từng giai đoạn cây."
            ],
            0)
    ];
}
