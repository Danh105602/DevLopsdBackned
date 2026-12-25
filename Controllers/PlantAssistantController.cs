using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WebApplication1.Authorization;
using WebApplication1.Data;
using WebApplication1.DTOs.PlantAssistant;
using WebApplication1.Services;

namespace WebApplication1.Controllers;

[ApiController]
[Route("api/plant-assistant")]
[Authorize(Policy = Permissions.DashboardRead)]
public sealed class PlantAssistantController : ControllerBase
{
    private const long MaxImageBytes = 8 * 1024 * 1024;
    private readonly IPlantAssistantService _assistant;
    private readonly AppDbContext _db;
    private readonly IOwnershipService _ownership;
    private readonly IWeatherService _weather;
    private readonly ILogger<PlantAssistantController> _logger;

    public PlantAssistantController(IPlantAssistantService assistant, AppDbContext db, IOwnershipService ownership, IWeatherService weather, ILogger<PlantAssistantController> logger)
    {
        _assistant = assistant;
        _db = db;
        _ownership = ownership;
        _weather = weather;
        _logger = logger;
    }

    [HttpGet("status")]
    public IActionResult Status() => Ok(new
    {
        configured = _assistant.IsConfigured,
        hasExternalAi = _assistant.HasExternalAi,
        activeProvider = _assistant.ActiveProvider,
        configuredProviders = _assistant.ConfiguredProviders,
        configurationHint = _assistant.HasExternalAi
            ? null
            : "Đang chạy chế độ Trợ lý IPM nội bộ (miễn phí, luôn sẵn sàng). Để bật AI phân tích ảnh lá bệnh miễn phí, thêm biến môi trường GEMINI_API_KEY (lấy tại aistudio.google.com/apikey) hoặc GROQ_API_KEY trên Render."
    });

    [HttpGet("plantings")]
    public async Task<IActionResult> GetAvailablePlantings(CancellationToken cancellationToken)
    {
        var query = _db.Plantings.AsNoTracking();
        if (!User.IsInRole("Admin"))
        {
            var userId = int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;
            if (userId == 0) return Unauthorized();
            query = query.Where(p => p.Field!.Farm!.OwnerId == userId);
        }

        var plantings = await query
            .OrderByDescending(p => p.PlantingDate)
            .Select(p => new { p.Id, p.FieldId, p.CropId, p.PlantingDate, p.ExpectedHarvestDate, p.Status })
            .ToListAsync(cancellationToken);
        return Ok(plantings);
    }

    [HttpPost("chat")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(11_000_000)]
    public async Task<IActionResult> Chat([FromForm] PlantAssistantChatRequestDto request, CancellationToken cancellationToken)
    {
        if (!_assistant.IsConfigured)
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Trợ lý AI chưa được cấu hình ở backend." });
        if (string.IsNullOrWhiteSpace(request.Message) && request.Image is null)
            return BadRequest(new { message = "Hãy nhập câu hỏi hoặc gửi ảnh cây trồng." });
        if (request.Image is { Length: > MaxImageBytes })
            return BadRequest(new { message = "Ảnh cần nhỏ hơn 8 MB." });

        string? cropName = null;
        if (request.PlantingId.HasValue)
        {
            var userId = int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;
            if (userId == 0) return Unauthorized();
            if (!User.IsInRole("Admin") && !await _ownership.OwnsPlantingAsync(request.PlantingId.Value, userId))
                return Forbid();

            cropName = await _db.Plantings.AsNoTracking()
                .Where(p => p.Id == request.PlantingId.Value)
                .Select(p => p.Crop!.Name)
                .FirstOrDefaultAsync(cancellationToken);
            if (cropName is null) return NotFound(new { message = "Không tìm thấy vụ mùa đã chọn." });
        }

        string? farmContext = null;
        if (request.PlantingId.HasValue)
        {
            var planting = await _db.Plantings.AsNoTracking()
                .Where(p => p.Id == request.PlantingId.Value)
                .Select(p => new
                {
                    p.Id,
                    p.PlantingDate,
                    p.ExpectedHarvestDate,
                    p.Status,
                    CropName = p.Crop!.Name,
                    CropCategory = p.Crop.Category,
                    CropDescription = p.Crop.Description,
                    CropGrowthDays = p.Crop.GrowthDays,
                    FieldId = p.FieldId,
                    FieldName = p.Field!.Name,
                    FarmId = p.Field.FarmId,
                    FarmName = p.Field.Farm!.Name,
                    FarmAddress = string.IsNullOrEmpty(p.Field.Farm.Address) ? p.Field.Farm.Location : p.Field.Farm.Address,
                    p.Field.Farm.Latitude,
                    p.Field.Farm.Longitude
                })
                .FirstOrDefaultAsync(cancellationToken);
            if (planting is null) return NotFound(new { message = "Không tìm thấy vụ mùa đã chọn." });

            var pestHistory = await _db.PestIncidents.AsNoTracking()
                .Where(p => p.PlantingId == planting.Id)
                .OrderByDescending(p => p.DetectedDate)
                .Take(8)
                .Select(p => new
                {
                    p.IncidentType,
                    p.IdentificationStatus,
                    p.PestName,
                    p.Severity,
                    p.DetectedDate,
                    p.Symptoms,
                    p.Treatment,
                    p.Status,
                    p.ResolutionDate,
                    Treatments = p.Treatments.OrderByDescending(t => t.TreatmentDate).Take(3)
                        .Select(t => new { t.TreatmentDate, t.TreatmentMethod, t.ProductName, t.Notes }).ToList(),
                    Inspections = p.Inspections.OrderByDescending(i => i.InspectionDate).Take(2)
                        .Select(i => new { i.InspectionDate, i.Severity, i.Assessment, i.Symptoms, i.Notes }).ToList()
                }).ToListAsync(cancellationToken);

            var devices = await _db.SensorDevices.AsNoTracking()
                .Where(d => d.FieldId == planting.FieldId)
                .Select(d => new { d.Id, d.Name, d.DeviceCode, d.IsActive, d.LastSeenAt })
                .ToListAsync(cancellationToken);
            var deviceIds = devices.Select(d => d.Id).ToArray();
            var latestReadings = new List<object>();
            if (deviceIds.Length > 0)
            {
                var latestTimes = _db.SensorReadings.AsNoTracking()
                    .Where(r => deviceIds.Contains(r.SensorDeviceId))
                    .GroupBy(r => r.SensorDeviceId)
                    .Select(g => new { SensorDeviceId = g.Key, MeasuredAtUtc = g.Max(r => r.MeasuredAtUtc) });
                latestReadings = await (from reading in _db.SensorReadings.AsNoTracking()
                                        join latest in latestTimes on new { reading.SensorDeviceId, reading.MeasuredAtUtc } equals new { latest.SensorDeviceId, latest.MeasuredAtUtc }
                                        select (object)new
                                        {
                                            reading.SensorDeviceId,
                                            reading.MeasuredAtUtc,
                                            reading.ReceivedAtUtc,
                                            reading.TemperatureC,
                                            reading.AirHumidityPercent,
                                            reading.SoilMoisturePercent,
                                            reading.PH,
                                            reading.LightLux
                                        }).ToListAsync(cancellationToken);
            }

            object weatherContext;
            if (planting.Latitude is null || planting.Longitude is null)
            {
                weatherContext = new { status = "unavailable", reason = "Nông trại chưa lưu tọa độ." };
            }
            else
            {
                try
                {
                    var forecast = await _weather.GetFarmWeatherAsync(planting.FarmId, planting.FarmName, planting.FarmAddress,
                        planting.Latitude.Value, planting.Longitude.Value, cancellationToken);
                    weatherContext = forecast is null
                        ? new { status = "unavailable", reason = "Không có dữ liệu dự báo." }
                        : new
                        {
                            status = "available",
                            forecast.Timezone,
                            forecast.RetrievedAtUtc,
                            current = forecast.Current,
                            nextDays = forecast.Forecast.Take(3),
                            advisories = forecast.Advisories.Take(5)
                        };
                }
                catch (HttpRequestException)
                {
                    weatherContext = new { status = "unavailable", reason = "Dịch vụ thời tiết tạm thời không truy cập được." };
                }
                catch (JsonException)
                {
                    weatherContext = new { status = "unavailable", reason = "Dữ liệu thời tiết nhận được không hợp lệ." };
                }
                catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
                {
                    weatherContext = new { status = "unavailable", reason = "Dịch vụ thời tiết phản hồi quá lâu." };
                }
            }

            farmContext = JsonSerializer.Serialize(new
            {
                planting = new { planting.Id, planting.CropName, planting.CropCategory, planting.CropDescription, planting.CropGrowthDays, planting.PlantingDate, planting.ExpectedHarvestDate, planting.Status, planting.FieldName, planting.FarmName, planting.FarmAddress },
                pestHistory,
                weather = weatherContext,
                sensors = new { devices, latestReadings }
            });
        }

        var history = ParseHistory(request.HistoryJson);
        string? imageDataUrl = null;
        if (request.Image is not null)
        {
            var (mimeType, valid) = await ValidateImageAsync(request.Image, cancellationToken);
            if (!valid) return BadRequest(new { message = "Chỉ nhận ảnh JPG, PNG hoặc WebP hợp lệ." });
            await using var memory = new MemoryStream();
            await request.Image.CopyToAsync(memory, cancellationToken);
            imageDataUrl = $"data:{mimeType};base64,{Convert.ToBase64String(memory.ToArray())}";
        }

        try
        {
            var reply = await _assistant.ReplyAsync(request.Message.Trim(), history, cropName, farmContext, imageDataUrl, cancellationToken);
            return Ok(new PlantAssistantChatResponseDto(reply.Text, cropName, reply.Provider));
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return StatusCode(StatusCodes.Status504GatewayTimeout, new { message = "AI phản hồi quá lâu. Vui lòng thử lại." });
        }
        catch (HttpRequestException ex)
        {
            _logger.LogWarning("Plant assistant provider request failed with status {StatusCode}.", (int?)ex.StatusCode);
            var providerStatus = (int?)ex.StatusCode;
            if (providerStatus == 401)
                return StatusCode(StatusCodes.Status502BadGateway, new { message = "Khóa OpenAI không hợp lệ hoặc đã bị thu hồi. Hãy cập nhật OpenAI:ApiKey trong User Secrets rồi khởi động lại backend.", providerStatus });
            if (providerStatus == 403)
                return StatusCode(StatusCodes.Status502BadGateway, new { message = "Tài khoản API chưa được cấp quyền dùng model AI đang cấu hình.", providerStatus });
            if (providerStatus == 404)
                return StatusCode(StatusCodes.Status502BadGateway, new { message = "Không tìm thấy model AI đang cấu hình. Kiểm tra OpenAI:Model trong backend.", providerStatus });
            if (providerStatus == 429)
                return StatusCode(StatusCodes.Status502BadGateway, new { message = "API OpenAI đã hết hạn mức hoặc đang giới hạn tốc độ. Kiểm tra billing và usage của project API.", providerStatus });
            if (providerStatus == 400)
                return StatusCode(StatusCodes.Status502BadGateway, new { message = "Dịch vụ AI từ chối nội dung yêu cầu. Hãy thử câu hỏi ngắn hơn hoặc bỏ ảnh đính kèm.", providerStatus });
            if (providerStatus >= 500)
                return StatusCode(StatusCodes.Status502BadGateway, new { message = "Dịch vụ OpenAI đang gặp sự cố. Vui lòng thử lại sau.", providerStatus });
            return StatusCode(StatusCodes.Status502BadGateway, new { message = "Hiện không kết nối được dịch vụ AI. Vui lòng thử lại sau." });
        }
    }

    private static List<PlantAssistantTurn> ParseHistory(string? historyJson)
    {
        if (string.IsNullOrWhiteSpace(historyJson)) return [];
        try
        {
            using var document = JsonDocument.Parse(historyJson);
            if (document.RootElement.ValueKind != JsonValueKind.Array) return [];
            var turns = new List<PlantAssistantTurn>();
            foreach (var item in document.RootElement.EnumerateArray().TakeLast(16))
            {
                if (!item.TryGetProperty("role", out var roleElement) || !item.TryGetProperty("text", out var textElement)) continue;
                var role = roleElement.GetString();
                var text = textElement.GetString()?.Trim();
                if (role is not ("user" or "assistant") || string.IsNullOrWhiteSpace(text)) continue;
                turns.Add(new PlantAssistantTurn(role, text[..Math.Min(text.Length, 2500)]));
            }
            return turns;
        }
        catch (JsonException)
        {
            return [];
        }
    }

    private static async Task<(string MimeType, bool Valid)> ValidateImageAsync(IFormFile file, CancellationToken cancellationToken)
    {
        if (file.Length == 0 || file.Length > MaxImageBytes) return (string.Empty, false);
        var expected = file.ContentType.ToLowerInvariant() switch
        {
            "image/jpeg" => (Mime: "image/jpeg", Signature: new byte[] { 0xFF, 0xD8, 0xFF }),
            "image/png" => (Mime: "image/png", Signature: new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }),
            "image/webp" => (Mime: "image/webp", Signature: new byte[] { 0x52, 0x49, 0x46, 0x46 }),
            _ => (Mime: string.Empty, Signature: Array.Empty<byte>())
        };
        if (string.IsNullOrEmpty(expected.Mime)) return (string.Empty, false);

        var header = new byte[expected.Signature.Length];
        await using var stream = file.OpenReadStream();
        var read = await stream.ReadAsync(header.AsMemory(), cancellationToken);
        if (read != expected.Signature.Length || !header.SequenceEqual(expected.Signature)) return (string.Empty, false);
        if (expected.Mime == "image/webp")
        {
            var webpHeader = new byte[12];
            stream.Position = 0;
            read = await stream.ReadAsync(webpHeader.AsMemory(), cancellationToken);
            if (read < 12 || !webpHeader.AsSpan(8, 4).SequenceEqual("WEBP"u8)) return (string.Empty, false);
        }
        return (expected.Mime, true);
    }
}
