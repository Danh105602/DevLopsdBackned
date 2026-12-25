using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WebApplication1.Data;

namespace WebApplication1.Controllers;

[ApiController]
[Route("api/public/trace")]
[AllowAnonymous]
public sealed class PublicTraceController : ControllerBase
{
    private readonly AppDbContext _db;

    public PublicTraceController(AppDbContext db) => _db = db;

    [HttpGet("harvests/{id:int}")]
    public async Task<IActionResult> TraceHarvest(int id, CancellationToken cancellationToken)
    {
        var harvest = await _db.Harvests.AsNoTracking()
            .Where(h => h.Id == id)
            .Select(h => new
            {
                h.Id,
                h.HarvestDate,
                h.QuantityKg,
                h.Quality,
                h.Notes,
                PlantingId = h.PlantingId,
                PlantingDate = h.Planting!.PlantingDate,
                ExpectedHarvestDate = h.Planting.ExpectedHarvestDate,
                PlantingStatus = h.Planting.Status,
                CropName = h.Planting.Crop!.Name,
                CropCategory = h.Planting.Crop.Category,
                CropGrowthDays = h.Planting.Crop.GrowthDays,
                CropDescription = h.Planting.Crop.Description,
                FieldId = h.Planting.FieldId,
                FieldName = h.Planting.Field!.Name,
                FieldAreaHa = h.Planting.Field.Area,
                FieldSoilType = h.Planting.Field.SoilType,
                FarmName = h.Planting.Field.Farm!.Name,
                FarmAddress = !string.IsNullOrEmpty(h.Planting.Field.Farm.Address)
                    ? h.Planting.Field.Farm.Address
                    : h.Planting.Field.Farm.Location,
                FarmLatitude = h.Planting.Field.Farm.Latitude,
                FarmLongitude = h.Planting.Field.Farm.Longitude,
                ProducerName = !string.IsNullOrEmpty(h.Planting.Field.Farm.Owner!.FullName)
                    ? h.Planting.Field.Farm.Owner.FullName
                    : h.Planting.Field.Farm.Owner.Username
            })
            .FirstOrDefaultAsync(cancellationToken);

        if (harvest is null)
            return NotFound(new { message = "Không tìm thấy thông tin lô thu hoạch này." });

        var careLogs = await _db.CareSchedules.AsNoTracking()
            .Where(c => c.PlantingId == harvest.PlantingId)
            .OrderBy(c => c.ScheduledDate)
            .Select(c => new
            {
                c.Id,
                c.TaskType,
                c.ScheduledDate,
                c.Status,
                c.CompletedAt,
                c.Notes
            })
            .ToListAsync(cancellationToken);

        var pestLogs = await _db.PestIncidents.AsNoTracking()
            .Where(p => p.PlantingId == harvest.PlantingId)
            .OrderBy(p => p.DetectedDate)
            .Select(p => new
            {
                p.Id,
                p.PestName,
                p.IncidentType,
                p.Severity,
                p.DetectedDate,
                p.Status,
                p.ResolutionDate,
                p.Treatment,
                Treatments = p.Treatments.OrderBy(t => t.TreatmentDate).Select(t => new
                {
                    t.TreatmentMethod,
                    t.ProductName,
                    t.TreatmentDate,
                    t.PreHarvestIntervalDays,
                    SafeHarvestDate = t.PreHarvestIntervalDays.HasValue && t.PreHarvestIntervalDays.Value > 0
                        ? (DateTime?)t.TreatmentDate.Date.AddDays(t.PreHarvestIntervalDays.Value)
                        : null
                }).ToList()
            })
            .ToListAsync(cancellationToken);

        var deviceIds = await _db.SensorDevices.AsNoTracking()
            .Where(d => d.FieldId == harvest.FieldId)
            .Select(d => d.Id)
            .ToListAsync(cancellationToken);

        object? environmentSummary = null;
        if (deviceIds.Count > 0)
        {
            var startUtc = harvest.PlantingDate.AddDays(-1);
            var endUtc = harvest.HarvestDate.AddDays(1);
            var stats = await _db.SensorReadings.AsNoTracking()
                .Where(r => deviceIds.Contains(r.SensorDeviceId) &&
                            r.MeasuredAtUtc >= startUtc && r.MeasuredAtUtc <= endUtc)
                .GroupBy(_ => 1)
                .Select(g => new
                {
                    SampleCount = g.Count(),
                    AvgTemperatureC = g.Average(r => (double?)r.TemperatureC),
                    AvgAirHumidityPercent = g.Average(r => (double?)r.AirHumidityPercent),
                    AvgSoilMoisturePercent = g.Average(r => (double?)r.SoilMoisturePercent),
                    AvgPH = g.Average(r => (double?)r.PH),
                    AvgLightLux = g.Average(r => (double?)r.LightLux)
                })
                .FirstOrDefaultAsync(cancellationToken);

            if (stats is not null && stats.SampleCount > 0)
            {
                environmentSummary = new
                {
                    stats.SampleCount,
                    AvgTemperatureC = stats.AvgTemperatureC.HasValue ? Math.Round(stats.AvgTemperatureC.Value, 1) : (double?)null,
                    AvgAirHumidityPercent = stats.AvgAirHumidityPercent.HasValue ? Math.Round(stats.AvgAirHumidityPercent.Value, 1) : (double?)null,
                    AvgSoilMoisturePercent = stats.AvgSoilMoisturePercent.HasValue ? Math.Round(stats.AvgSoilMoisturePercent.Value, 1) : (double?)null,
                    AvgPH = stats.AvgPH.HasValue ? Math.Round(stats.AvgPH.Value, 2) : (double?)null,
                    AvgLightLux = stats.AvgLightLux.HasValue ? Math.Round(stats.AvgLightLux.Value, 0) : (double?)null
                };
            }
        }

        var allTreatments = pestLogs.SelectMany(p => p.Treatments).ToList();
        var hasChemical = allTreatments.Any(t => string.Equals(t.TreatmentMethod, "Chemical", StringComparison.OrdinalIgnoreCase));
        var latestSafeDate = allTreatments
            .Where(t => t.SafeHarvestDate.HasValue)
            .Select(t => t.SafeHarvestDate!.Value)
            .OrderByDescending(d => d)
            .Cast<DateTime?>()
            .FirstOrDefault();
        var phiViolated = latestSafeDate.HasValue && harvest.HarvestDate.Date < latestSafeDate.Value.Date;
        var phiCompliance = new
        {
            Status = !hasChemical && !latestSafeDate.HasValue
                ? "NoChemicalUsed"
                : phiViolated
                    ? "Caution"
                    : "SafeVerified",
            LatestSafeHarvestDate = latestSafeDate,
            Message = !hasChemical && !latestSafeDate.HasValue
                ? "Không ghi nhận sử dụng thuốc bảo vệ thực vật hóa học trong vụ mùa."
                : phiViolated
                    ? $"Cần kiểm tra lại: ngày thu hoạch sớm hơn mốc cách ly PHI ({latestSafeDate:dd/MM/yyyy})."
                    : latestSafeDate.HasValue
                        ? $"Đạt chuẩn thời gian cách ly an toàn BVTV (hết cách ly từ {latestSafeDate:dd/MM/yyyy}, thu hoạch ngày {harvest.HarvestDate:dd/MM/yyyy})."
                        : "Có ghi nhận xử lý dịch hại an toàn trong vụ mùa."
        };

        return Ok(new
        {
            TraceCode = $"SF-H{harvest.Id:D5}",
            VerifiedAtUtc = DateTime.UtcNow,
            PhiCompliance = phiCompliance,
            Harvest = new
            {
                harvest.Id,
                harvest.HarvestDate,
                harvest.QuantityKg,
                harvest.Quality,
                harvest.Notes
            },
            Crop = new
            {
                Name = harvest.CropName,
                Category = harvest.CropCategory,
                GrowthDays = harvest.CropGrowthDays,
                Description = harvest.CropDescription
            },
            Planting = new
            {
                Id = harvest.PlantingId,
                harvest.PlantingDate,
                harvest.ExpectedHarvestDate,
                Status = harvest.PlantingStatus
            },
            Origin = new
            {
                FarmName = harvest.FarmName,
                Address = harvest.FarmAddress,
                Latitude = harvest.FarmLatitude,
                Longitude = harvest.FarmLongitude,
                FieldName = harvest.FieldName,
                AreaHa = harvest.FieldAreaHa,
                SoilType = harvest.FieldSoilType,
                ProducerName = harvest.ProducerName
            },
            CareLogs = careLogs,
            PestLogs = pestLogs,
            EnvironmentSummary = environmentSummary
        });
    }
}
