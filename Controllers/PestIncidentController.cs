using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WebApplication1.Authorization;
using WebApplication1.Data;
using WebApplication1.DTOs.PestIncident;
using WebApplication1.Models;
using WebApplication1.Services;

namespace WebApplication1.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class PestIncidentController : ControllerBase
    {
        private readonly IPestIncidentService _service;
        private readonly IOwnershipService _ownership;
        private readonly IAuditLogService _auditLog;
        private readonly IFileService _files;
        private readonly AppDbContext _db;
        private readonly IPestRiskForecastService _riskForecast;
        private readonly ITelegramNotificationService _telegram;
        private static readonly string[] TreatmentMethods = ["Manual", "Biological", "Chemical", "Cultivation", "Other"];
        private static readonly string[] Assessments = ["Improving", "Unchanged", "Worsening", "Controlled"];

        public PestIncidentController(
            IPestIncidentService service,
            IOwnershipService ownership,
            IAuditLogService auditLog,
            IFileService files,
            AppDbContext db,
            IPestRiskForecastService riskForecast,
            ITelegramNotificationService telegram)
        {
            _service = service;
            _ownership = ownership;
            _auditLog = auditLog;
            _files = files;
            _db = db;
            _riskForecast = riskForecast;
            _telegram = telegram;
        }

        [HttpGet]
        [Authorize(Policy = Permissions.PestIncidentRead)]
        public async Task<IActionResult> GetAll([FromQuery] PestIncidentFilterDto filter)
        {
            if (!string.IsNullOrWhiteSpace(filter.Severity) && !PestIncidentSeverities.IsValid(filter.Severity))
                return BadRequest(new { message = "Mức độ không hợp lệ." });
            if (!string.IsNullOrWhiteSpace(filter.Status) && !PestIncidentStatuses.IsValid(filter.Status))
                return BadRequest(new { message = "Trạng thái không hợp lệ." });
            if (filter.From.HasValue && filter.To.HasValue && filter.From.Value.Date > filter.To.Value.Date)
                return BadRequest(new { message = "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc." });

            var incidents = await _service.GetAllAsync(filter);
            if (!User.IsInRole("Admin"))
            {
                if (!TryGetUserId(out var userId)) return Unauthorized();
                var owned = new List<PestIncident>();
                foreach (var incident in incidents)
                    if (await _ownership.OwnsPlantingAsync(incident.PlantingId, userId)) owned.Add(incident);
                incidents = owned;
            }
            await _auditLog.RecordReadAsync("PestIncident", 0, isList: true);
            return Ok(incidents.Select(Map).ToList());
        }

        [HttpGet("statistics")]
        [Authorize(Policy = Permissions.PestIncidentRead)]
        public async Task<ActionResult<PestIncidentStatisticsDto>> Statistics([FromQuery] PestIncidentFilterDto filter)
        {
            var incidents = await ScopedIncidents(filter);
            var total = incidents.Count;
            var resolved = incidents.Count(x => x.Status == PestIncidentStatuses.Resolved);
            return Ok(new PestIncidentStatisticsDto
            {
                Total = total,
                InProgress = total - resolved,
                Controlled = resolved,
                Critical = incidents.Count(x => x.Severity == PestIncidentSeverities.Critical),
                AffectedAreaTotal = incidents.Sum(x => x.AffectedArea ?? 0),
                ControlledRatePercent = total == 0 ? 0 : Math.Round(resolved * 100d / total, 1),
                AverageTreatmentsPerIncident = total == 0 ? 0 : Math.Round(incidents.Average(x => x.Treatments.Count), 1),
                ByMonth = incidents.GroupBy(x => x.DetectedDate.ToString("yyyy-MM"))
                    .OrderBy(x => x.Key).Select(x => new PestIncidentCountDto { Name = x.Key, Count = x.Count() }).ToList(),
                ByType = incidents.GroupBy(x => x.IncidentType)
                    .Select(x => new PestIncidentCountDto { Name = x.Key, Count = x.Count() }).ToList(),
                BySeverity = incidents.GroupBy(x => x.Severity)
                    .Select(x => new PestIncidentCountDto { Name = x.Key, Count = x.Count() }).ToList(),
                ByField = incidents.GroupBy(x => new { x.Planting!.FieldId, x.Planting.Field!.Name })
                    .OrderByDescending(x => x.Count())
                    .Select(x => new PestIncidentCountDto { Name = x.Key.Name, Count = x.Count(), AffectedArea = x.Sum(i => i.AffectedArea ?? 0) }).ToList()
            });
        }

        [HttpGet("risk-forecast")]
        [Authorize(Policy = Permissions.PestIncidentRead)]
        public async Task<IActionResult> RiskForecast(CancellationToken cancellationToken)
        {
            var isAdmin = User.IsInRole("Admin");
            int? ownerId = TryGetUserId(out var uid) ? uid : null;
            if (!isAdmin && ownerId is null) return Unauthorized();

            var forecast = await _riskForecast.GetRiskForecastAsync(ownerId, isAdmin, cancellationToken);
            return Ok(forecast);
        }

        [HttpGet("library")]
        [Authorize(Policy = Permissions.PestIncidentRead)]
        public IActionResult Library([FromQuery] string? search, [FromQuery] string? category)
        {
            return Ok(_riskForecast.GetIpmLibrary(search, category));
        }

        [HttpGet("{id:int}")]
        [Authorize(Policy = Permissions.PestIncidentRead)]
        public async Task<IActionResult> GetById(int id)
        {
            var incident = await _service.GetByIdAsync(id);
            if (incident == null) return NotFound(new { message = "Không tìm thấy sự cố sâu bệnh." });
            if (!await CanAccessPlanting(incident.PlantingId)) return Forbidden();
            await _auditLog.RecordReadAsync("PestIncident", id);
            return Ok(Map(incident));
        }

        [HttpPost]
        [Authorize(Policy = Permissions.PestIncidentCreate)]
        public async Task<IActionResult> Create([FromBody] PestIncidentCreateDto dto)
        {
            if (!await CanAccessPlanting(dto.PlantingId)) return Forbidden();
            if (!await _ownership.PlantingExistsAsync(dto.PlantingId)) return NotFound(new { message = "Không tìm thấy vụ trồng." });
            if (!PestIncidentSeverities.IsValid(dto.Severity)) return BadRequest(new { message = "Mức độ không hợp lệ." });
            if (!PestIncidentTypes.IsValid(dto.IncidentType)) return BadRequest(new { message = "Loại sự cố không hợp lệ." });
            if (!PestIdentificationStatuses.IsValid(dto.IdentificationStatus)) return BadRequest(new { message = "Trạng thái xác định không hợp lệ." });
            var dateError = await ValidateIncidentDate(dto.PlantingId, dto.DetectedDate);
            if (dateError != null) return BadRequest(new { message = dateError });

            var incident = new PestIncident
            {
                PlantingId = dto.PlantingId,
                ReportedByUserId = CurrentUserId(),
                IncidentType = dto.IncidentType,
                IdentificationStatus = dto.IdentificationStatus,
                PestName = dto.PestName.Trim(), Severity = dto.Severity,
                DetectedDate = dto.DetectedDate, AffectedArea = dto.AffectedArea,
                Symptoms = dto.Symptoms.Trim(), Treatment = dto.Treatment.Trim(),
                Status = PestIncidentStatuses.Open, Notes = dto.Notes.Trim()
            };
            var created = await _service.CreateAsync(incident);
            var hydrated = await _service.GetByIdAsync(created.Id) ?? created;

            if (hydrated.Severity == PestIncidentSeverities.Critical)
            {
                var farmName = hydrated.Planting?.Field?.Farm?.Name ?? "Nông trại";
                var fieldName = hydrated.Planting?.Field?.Name ?? $"Thửa #{hydrated.Planting?.FieldId}";
                var cropName = hydrated.Planting?.Crop?.Name ?? "Cây trồng";
                _ = _telegram.SendAsync(
                    $"🚨 <b>SmartFarm CẢNH BÁO SÂU BỆNH NGHIÊM TRỌNG</b>\n" +
                    $"🌾 {farmName} · {fieldName} ({cropName})\n" +
                    $"🐛 Sự cố: <b>{hydrated.PestName}</b>\n" +
                    $"🕒 Phát hiện: {hydrated.DetectedDate:dd/MM/yyyy}");
            }

            return CreatedAtAction(nameof(GetById), new { id = created.Id }, Map(hydrated));
        }

        [HttpPut("{id:int}")]
        [Authorize(Policy = Permissions.PestIncidentUpdate)]
        public async Task<IActionResult> Update(int id, [FromBody] PestIncidentUpdateDto dto)
        {
            var current = await _service.GetByIdAsync(id);
            if (current == null) return NotFound(new { message = "Không tìm thấy sự cố sâu bệnh." });
            if (!await CanAccessPlanting(current.PlantingId)) return Forbidden();
            if (!PestIncidentSeverities.IsValid(dto.Severity)) return BadRequest(new { message = "Mức độ không hợp lệ." });
            if (!PestIncidentTypes.IsValid(dto.IncidentType)) return BadRequest(new { message = "Loại sự cố không hợp lệ." });
            if (!PestIdentificationStatuses.IsValid(dto.IdentificationStatus)) return BadRequest(new { message = "Trạng thái xác định không hợp lệ." });
            if (!PestIncidentStatuses.IsValid(dto.Status)) return BadRequest(new { message = "Trạng thái không hợp lệ." });
            if (!CanTransition(current.Status, dto.Status)) return Conflict(new { message = "Trạng thái chỉ được chuyển Open → Treated → Resolved." });
            var detectionError = await ValidateIncidentDate(current.PlantingId, dto.DetectedDate);
            if (detectionError != null) return BadRequest(new { message = detectionError });
            if (dto.Status == PestIncidentStatuses.Resolved && dto.ResolutionDate == null)
                return BadRequest(new { message = "Cần ngày giải quyết khi đóng sự cố." });
            if (dto.ResolutionDate.HasValue && (dto.Status != PestIncidentStatuses.Resolved || dto.ResolutionDate.Value.Date < dto.DetectedDate.Date || dto.ResolutionDate.Value.Date > DateTime.UtcNow.Date))
                return BadRequest(new { message = "Ngày giải quyết phải từ ngày phát hiện đến hôm nay." });

            var updated = await _service.UpdateAsync(id, new PestIncident
            {
                IncidentType = dto.IncidentType, IdentificationStatus = dto.IdentificationStatus,
                PestName = dto.PestName.Trim(), Severity = dto.Severity, DetectedDate = dto.DetectedDate,
                AffectedArea = dto.AffectedArea, Symptoms = dto.Symptoms.Trim(), Treatment = dto.Treatment.Trim(),
                Status = dto.Status, ResolutionDate = dto.ResolutionDate, Notes = dto.Notes.Trim()
            });
            if (updated == null) return NotFound();
            return Ok(Map(await _service.GetByIdAsync(id) ?? updated));
        }

        [HttpGet("{id:int}/treatments")]
        [Authorize(Policy = Permissions.PestIncidentRead)]
        public async Task<IActionResult> GetTreatments(int id)
        {
            var incident = await _service.GetByIdAsync(id);
            if (incident == null) return NotFound();
            if (!await CanAccessPlanting(incident.PlantingId)) return Forbidden();
            return Ok(Map(incident).Treatments);
        }

        [HttpPost("{id:int}/treatments")]
        [Authorize(Policy = Permissions.PestIncidentUpdate)]
        public async Task<IActionResult> AddTreatment(int id, [FromBody] PestTreatmentCreateDto dto)
        {
            var incident = await _service.GetByIdAsync(id);
            if (incident == null) return NotFound();
            if (!await CanAccessPlanting(incident.PlantingId)) return Forbidden();
            if (incident.Status == PestIncidentStatuses.Resolved) return Conflict(new { message = "Sự cố đã đóng; hãy tạo sự cố mới nếu tái phát." });
            if (!TreatmentMethods.Contains(dto.TreatmentMethod)) return BadRequest(new { message = "Phương pháp xử lý không hợp lệ." });
            if (dto.TreatmentDate.Date < incident.DetectedDate.Date || dto.TreatmentDate.Date > DateTime.UtcNow.Date)
                return BadRequest(new { message = "Ngày xử lý phải từ ngày phát hiện đến hôm nay." });
            var treatment = await _service.AddTreatmentAsync(new PestTreatment
            {
                PestIncidentId = id,
                TreatmentMethod = dto.TreatmentMethod,
                ProductName = dto.ProductName.Trim(),
                ActiveIngredient = dto.ActiveIngredient.Trim(),
                Dosage = dto.Dosage.Trim(),
                TreatedArea = dto.TreatedArea,
                PreHarvestIntervalDays = dto.PreHarvestIntervalDays,
                CostVnd = dto.CostVnd,
                TreatmentDate = dto.TreatmentDate,
                PerformedByUserId = CurrentUserId(),
                Notes = dto.Notes.Trim()
            });

            if (incident.Status == PestIncidentStatuses.Open)
                await _service.UpdateAsync(id, new PestIncident
                {
                    PestName = incident.PestName,
                    IncidentType = incident.IncidentType,
                    IdentificationStatus = incident.IdentificationStatus,
                    Severity = incident.Severity,
                    DetectedDate = incident.DetectedDate,
                    AffectedArea = incident.AffectedArea,
                    Symptoms = incident.Symptoms,
                    Treatment = incident.Treatment,
                    Status = PestIncidentStatuses.Treated,
                    Notes = incident.Notes
                });

            var followUpCreated = false;
            if (dto.AutoCreateFollowUpTask)
            {
                var followDate = dto.TreatmentDate.Date.AddDays(Math.Clamp(dto.FollowUpDays, 1, 30));
                _db.CareSchedules.Add(new CareSchedule
                {
                    PlantingId = incident.PlantingId,
                    TaskType = "Kiểm tra sâu bệnh",
                    ScheduledDate = followDate,
                    Status = CareScheduleStatuses.Pending,
                    Notes = $"Tự động nhắc kiểm tra hiệu quả xử lý '{incident.PestName}' ({dto.ProductName.Trim()}).".Trim()
                });
                followUpCreated = true;
            }

            var expenseRecorded = false;
            if (dto.AutoRecordExpense && dto.CostVnd is > 0 && incident.Planting?.Field?.FarmId is > 0)
            {
                var desc = string.IsNullOrWhiteSpace(dto.ProductName)
                    ? $"Xử lý sâu bệnh: {incident.PestName}"
                    : $"Xử lý {incident.PestName} ({dto.ProductName.Trim()})";
                _db.FarmExpenses.Add(new FarmExpense
                {
                    FarmId = incident.Planting.Field.FarmId,
                    PlantingId = incident.PlantingId,
                    Category = ExpenseCategories.Pesticides,
                    Description = desc.Length > 160 ? desc[..160] : desc,
                    Amount = dto.CostVnd.Value,
                    ExpenseDate = dto.TreatmentDate.Date,
                    Notes = $"Đồng bộ tự động từ sự cố PD-{incident.Id:D4}."
                });
                expenseRecorded = true;
            }

            if (followUpCreated || expenseRecorded)
                await _db.SaveChangesAsync();

            var refreshed = await _service.GetByIdAsync(id);
            var resistanceWarning = refreshed is not null ? DetectResistanceWarning(refreshed.Treatments) : null;
            var mapped = MapTreatment(treatment);
            mapped.ResistanceWarning = resistanceWarning;
            mapped.FollowUpTaskCreated = followUpCreated;
            mapped.ExpenseRecorded = expenseRecorded;
            return Ok(mapped);
        }

        [HttpGet("{id:int}/inspections")]
        [Authorize(Policy = Permissions.PestIncidentRead)]
        public async Task<IActionResult> GetInspections(int id)
        {
            var incident = await _service.GetByIdAsync(id);
            if (incident == null) return NotFound();
            if (!await CanAccessPlanting(incident.PlantingId)) return Forbidden();
            return Ok(Map(incident).Inspections);
        }

        [HttpPost("{id:int}/inspections")]
        [Authorize(Policy = Permissions.PestIncidentUpdate)]
        public async Task<IActionResult> AddInspection(int id, [FromBody] PestInspectionCreateDto dto)
        {
            var incident = await _service.GetByIdAsync(id);
            if (incident == null) return NotFound();
            if (!await CanAccessPlanting(incident.PlantingId)) return Forbidden();
            if (!PestIncidentSeverities.IsValid(dto.Severity)) return BadRequest(new { message = "Mức độ không hợp lệ." });
            if (!Assessments.Contains(dto.Assessment)) return BadRequest(new { message = "Đánh giá diễn biến không hợp lệ." });
            if (dto.InspectionDate.Date < incident.DetectedDate.Date || dto.InspectionDate.Date > DateTime.UtcNow.Date)
                return BadRequest(new { message = "Ngày kiểm tra phải từ ngày phát hiện đến hôm nay." });
            var inspection = await _service.AddInspectionAsync(new PestInspection
            {
                PestIncidentId = id, InspectionDate = dto.InspectionDate, Severity = dto.Severity,
                AffectedArea = dto.AffectedArea, Symptoms = dto.Symptoms.Trim(), Assessment = dto.Assessment,
                Notes = dto.Notes.Trim(), InspectedByUserId = CurrentUserId()
            });
            if (dto.Assessment == "Controlled" && incident.Status != PestIncidentStatuses.Resolved)
                await _service.UpdateAsync(id, new PestIncident { PestName = incident.PestName, IncidentType = incident.IncidentType,
                    IdentificationStatus = incident.IdentificationStatus, Severity = dto.Severity, DetectedDate = incident.DetectedDate,
                    AffectedArea = dto.AffectedArea ?? incident.AffectedArea, Symptoms = dto.Symptoms, Treatment = incident.Treatment,
                    Status = PestIncidentStatuses.Resolved, ResolutionDate = dto.InspectionDate, Notes = incident.Notes });
            return Ok(MapInspection(inspection));
        }

        [HttpPost("{id:int}/attachments")]
        [Authorize(Policy = Permissions.PestIncidentCreate)]
        [RequestSizeLimit(5_500_000)]
        [Consumes("multipart/form-data")]
        public async Task<IActionResult> AddAttachment(int id, [FromForm] PestIncidentAttachmentUploadDto upload)
        {
            var incident = await _service.GetByIdAsync(id);
            if (incident == null) return NotFound();
            if (!await CanAccessPlanting(incident.PlantingId)) return Forbidden();
            var file = upload.File;
            var category = upload.Category;
            if (file == null || file.Length == 0 || file.Length > 5_000_000) return BadRequest(new { message = "Ảnh phải có dung lượng từ 1 byte đến 5 MB." });
            if (category is not ("Detection" or "Treatment" or "Inspection")) return BadRequest(new { message = "Loại ảnh không hợp lệ." });
            var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
            if (!new[] { ".jpg", ".jpeg", ".png", ".webp" }.Contains(extension) || file.ContentType is not ("image/jpeg" or "image/png" or "image/webp"))
                return BadRequest(new { message = "Chỉ nhận ảnh JPG, PNG hoặc WebP." });
            if (!await HasValidImageSignature(file, extension))
                return BadRequest(new { message = "Nội dung file không khớp với định dạng ảnh đã chọn." });
            var stored = await _files.UploadFileAsync(file);
            var attachment = await _service.AddAttachmentAsync(new PestIncidentAttachment
            {
                PestIncidentId = id, StoredFileId = stored.Id, Category = category, UploadedByUserId = CurrentUserId()
            });
            return Ok(MapAttachment(attachment));
        }

        [HttpDelete("attachments/{attachmentId:int}")]
        [Authorize(Policy = Permissions.PestIncidentUpdate)]
        public async Task<IActionResult> DeleteAttachment(int attachmentId)
        {
            var attachment = await _service.GetAttachmentAsync(attachmentId);
            if (attachment == null) return NotFound();
            if (attachment.PestIncident == null || !await CanAccessPlanting(attachment.PestIncident.PlantingId)) return Forbidden();
            await _service.DeleteAttachmentAsync(attachmentId);
            return NoContent();
        }

        [HttpDelete("{id:int}")]
        [Authorize(Policy = Permissions.PestIncidentDelete)]
        public async Task<IActionResult> Delete(int id)
        {
            var incident = await _service.GetByIdAsync(id);
            if (incident == null) return NotFound();
            if (!await CanAccessPlanting(incident.PlantingId)) return Forbidden();
            return await _service.DeleteAsync(id) ? NoContent() : NotFound();
        }

        private async Task<List<PestIncident>> ScopedIncidents(PestIncidentFilterDto filter)
        {
            var items = await _service.GetAllAsync(filter);
            if (User.IsInRole("Admin")) return items;
            if (!TryGetUserId(out var userId)) return [];
            var owned = new List<PestIncident>();
            foreach (var item in items) if (await _ownership.OwnsPlantingAsync(item.PlantingId, userId)) owned.Add(item);
            return owned;
        }

        private async Task<string?> ValidateIncidentDate(int plantingId, DateTime date)
        {
            if (date.Date > DateTime.UtcNow.Date) return "Ngày phát hiện không được ở tương lai.";
            var plantingDate = await _ownership.GetPlantingDateAsync(plantingId);
            if (plantingDate == null) return "Không tìm thấy vụ trồng.";
            return date.Date < plantingDate.Value.Date ? "Ngày phát hiện không được trước ngày gieo trồng." : null;
        }

        private static async Task<bool> HasValidImageSignature(IFormFile file, string extension)
        {
            await using var stream = file.OpenReadStream();
            var header = new byte[12];
            var read = await stream.ReadAsync(header.AsMemory(0, header.Length));
            if (extension is ".jpg" or ".jpeg") return read >= 3 && header[0] == 0xFF && header[1] == 0xD8 && header[2] == 0xFF;
            if (extension == ".png") return read >= 8 && header.AsSpan(0, 8).SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A });
            return extension == ".webp" && read >= 12 &&
                System.Text.Encoding.ASCII.GetString(header, 0, 4) == "RIFF" &&
                System.Text.Encoding.ASCII.GetString(header, 8, 4) == "WEBP";
        }

        private async Task<bool> CanAccessPlanting(int plantingId) => User.IsInRole("Admin") ||
            (TryGetUserId(out var userId) && await _ownership.OwnsPlantingAsync(plantingId, userId));
        private int CurrentUserId() => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;
        private bool TryGetUserId(out int id) => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out id);
        private ObjectResult Forbidden() => StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền thao tác trên sự cố này." });
        private static bool CanTransition(string current, string next) => current == next ||
            (current == PestIncidentStatuses.Open && next == PestIncidentStatuses.Treated) ||
            (current == PestIncidentStatuses.Treated && next == PestIncidentStatuses.Resolved);

        private static PestIncidentResponseDto Map(PestIncident item)
        {
            var todayUtc = DateTime.UtcNow.Date;
            var activePhi = item.Treatments
                .Where(t => t.PreHarvestIntervalDays is > 0)
                .Select(t => t.TreatmentDate.Date.AddDays(t.PreHarvestIntervalDays!.Value))
                .Where(d => d >= todayUtc)
                .OrderByDescending(d => d)
                .Cast<DateTime?>()
                .FirstOrDefault();

            return new()
            {
                Id = item.Id,
                PlantingId = item.PlantingId,
                FarmId = item.Planting?.Field?.FarmId ?? 0,
                FarmName = item.Planting?.Field?.Farm?.Name ?? string.Empty,
                FieldId = item.Planting?.FieldId ?? 0,
                FieldName = item.Planting?.Field?.Name ?? string.Empty,
                CropId = item.Planting?.CropId ?? 0,
                CropName = item.Planting?.Crop?.Name ?? string.Empty,
                ReportedBy = item.ReportedBy?.Username,
                PestName = item.PestName,
                IncidentType = item.IncidentType,
                IdentificationStatus = item.IdentificationStatus,
                Severity = item.Severity,
                DetectedDate = item.DetectedDate,
                AffectedArea = item.AffectedArea,
                Symptoms = item.Symptoms,
                Treatment = item.Treatment,
                Status = item.Status,
                ResolutionDate = item.ResolutionDate,
                Notes = item.Notes,
                CreatedAt = item.CreatedAt,
                ActivePhiUntil = activePhi,
                TotalTreatmentCostVnd = item.Treatments.Sum(t => t.CostVnd ?? 0m),
                ResistanceWarning = DetectResistanceWarning(item.Treatments),
                Treatments = item.Treatments.OrderBy(x => x.TreatmentDate).Select(MapTreatment).ToList(),
                Inspections = item.Inspections.OrderBy(x => x.InspectionDate).Select(MapInspection).ToList(),
                Attachments = item.Attachments.OrderBy(x => x.CreatedAt).Select(MapAttachment).ToList()
            };
        }

        public static string? DetectResistanceWarning(IEnumerable<PestTreatment> treatments)
        {
            var chemical = treatments
                .Where(t => !string.IsNullOrWhiteSpace(t.ActiveIngredient))
                .OrderBy(t => t.TreatmentDate)
                .ThenBy(t => t.Id)
                .ToList();

            if (chemical.Count < 2) return null;

            var last = chemical[^1].ActiveIngredient.Trim();
            var streak = 1;
            for (var i = chemical.Count - 2; i >= 0; i--)
            {
                if (string.Equals(chemical[i].ActiveIngredient.Trim(), last, StringComparison.OrdinalIgnoreCase))
                    streak++;
                else
                    break;
            }

            return streak >= 2
                ? $"Cảnh báo nguy cơ kháng thuốc: Hoạt chất \"{last}\" đã được sử dụng {streak} lần liên tiếp. Nên luân phiên sang nhóm hoạt chất khác hoặc kết hợp biện pháp sinh học."
                : null;
        }

        private static PestTreatmentResponseDto MapTreatment(PestTreatment item) => new()
        {
            Id = item.Id,
            TreatmentMethod = item.TreatmentMethod,
            ProductName = item.ProductName,
            ActiveIngredient = item.ActiveIngredient,
            Dosage = item.Dosage,
            TreatedArea = item.TreatedArea,
            PreHarvestIntervalDays = item.PreHarvestIntervalDays,
            SafeHarvestDate = item.PreHarvestIntervalDays is > 0
                ? item.TreatmentDate.Date.AddDays(item.PreHarvestIntervalDays.Value)
                : null,
            CostVnd = item.CostVnd,
            TreatmentDate = item.TreatmentDate,
            PerformedBy = item.PerformedBy?.Username,
            Notes = item.Notes
        };
        private static PestInspectionResponseDto MapInspection(PestInspection item) => new()
        {
            Id = item.Id, InspectionDate = item.InspectionDate, Severity = item.Severity,
            AffectedArea = item.AffectedArea, Symptoms = item.Symptoms, Assessment = item.Assessment,
            Notes = item.Notes, InspectedBy = item.InspectedBy?.Username
        };
        private static PestAttachmentResponseDto MapAttachment(PestIncidentAttachment item) => new()
        {
            Id = item.Id, StoredFileId = item.StoredFileId, FileName = item.StoredFile?.FileName ?? string.Empty,
            ContentType = item.StoredFile?.ContentType ?? string.Empty, Category = item.Category,
            CreatedAt = item.CreatedAt, DownloadUrl = $"/files/{item.StoredFileId}"
        };
    }
}
