using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WebApplication1.Authorization;
using WebApplication1.Data;
using WebApplication1.DTOs.Sensors;
using WebApplication1.Models;
using WebApplication1.Services;

namespace WebApplication1.Controllers;

[ApiController]
[Route("api/irrigation-schedules")]
[Authorize(Policy = Permissions.SensorIrrigationControl)]
public sealed class IrrigationSchedulesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IOwnershipService _ownership;

    public IrrigationSchedulesController(AppDbContext db, IOwnershipService ownership)
    {
        _db = db;
        _ownership = ownership;
    }

    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] int? sensorDeviceId)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();

        var query = _db.IrrigationSchedules.AsNoTracking()
            .Include(s => s.SensorDevice)
            .ThenInclude(d => d!.Field)
            .ThenInclude(f => f!.Farm)
            .AsQueryable();

        if (!User.IsInRole("Admin"))
            query = query.Where(s => s.SensorDevice!.Field!.Farm!.OwnerId == userId);

        if (sensorDeviceId.HasValue)
            query = query.Where(s => s.SensorDeviceId == sensorDeviceId.Value);

        var items = await query
            .OrderBy(s => s.StartTimeLocal)
            .ThenBy(s => s.Id)
            .ToListAsync();

        return Ok(items.Select(Map));
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] IrrigationScheduleCreateDto dto)
    {
        var normalizedDays = NormalizeDaysOfWeek(dto.DaysOfWeek);
        if (normalizedDays is null)
            return BadRequest("DaysOfWeek phải gồm các ngày từ 1 (Thứ 2) đến 7 (Chủ nhật), cách nhau bằng dấu phẩy.");

        if (!await CanAccessDeviceAsync(dto.SensorDeviceId))
            return Forbid();

        var device = await _db.SensorDevices.AsNoTracking().FirstOrDefaultAsync(d => d.Id == dto.SensorDeviceId);
        if (device is null) return NotFound("Không tìm thấy thiết bị cảm biến.");

        var entity = new IrrigationSchedule
        {
            SensorDeviceId = dto.SensorDeviceId,
            Name = dto.Name.Trim(),
            DaysOfWeek = normalizedDays,
            StartTimeLocal = dto.StartTimeLocal.Trim(),
            DurationSeconds = dto.DurationSeconds,
            MaxSoilMoisturePercent = dto.MaxSoilMoisturePercent,
            SkipIfRainProbabilityAtLeast = dto.SkipIfRainProbabilityAtLeast,
            IsEnabled = dto.IsEnabled,
            CreatedAt = DateTime.UtcNow
        };

        _db.IrrigationSchedules.Add(entity);
        await _db.SaveChangesAsync();
        entity.SensorDevice = device;
        return CreatedAtAction(nameof(GetAll), new { sensorDeviceId = entity.SensorDeviceId }, Map(entity));
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] IrrigationScheduleCreateDto dto)
    {
        var normalizedDays = NormalizeDaysOfWeek(dto.DaysOfWeek);
        if (normalizedDays is null)
            return BadRequest("DaysOfWeek phải gồm các ngày từ 1 (Thứ 2) đến 7 (Chủ nhật), cách nhau bằng dấu phẩy.");

        var existing = await _db.IrrigationSchedules
            .Include(s => s.SensorDevice)
            .FirstOrDefaultAsync(s => s.Id == id);
        if (existing is null) return NotFound();

        if (!await CanAccessDeviceAsync(existing.SensorDeviceId) || !await CanAccessDeviceAsync(dto.SensorDeviceId))
            return Forbid();

        existing.SensorDeviceId = dto.SensorDeviceId;
        existing.Name = dto.Name.Trim();
        existing.DaysOfWeek = normalizedDays;
        existing.StartTimeLocal = dto.StartTimeLocal.Trim();
        existing.DurationSeconds = dto.DurationSeconds;
        existing.MaxSoilMoisturePercent = dto.MaxSoilMoisturePercent;
        existing.SkipIfRainProbabilityAtLeast = dto.SkipIfRainProbabilityAtLeast;
        existing.IsEnabled = dto.IsEnabled;

        await _db.SaveChangesAsync();
        return Ok(Map(existing));
    }

    [HttpPatch("{id:int}/toggle")]
    public async Task<IActionResult> Toggle(int id)
    {
        var existing = await _db.IrrigationSchedules
            .Include(s => s.SensorDevice)
            .FirstOrDefaultAsync(s => s.Id == id);
        if (existing is null) return NotFound();

        if (!await CanAccessDeviceAsync(existing.SensorDeviceId))
            return Forbid();

        existing.IsEnabled = !existing.IsEnabled;
        await _db.SaveChangesAsync();
        return Ok(Map(existing));
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var existing = await _db.IrrigationSchedules.FirstOrDefaultAsync(s => s.Id == id);
        if (existing is null) return NotFound();

        if (!await CanAccessDeviceAsync(existing.SensorDeviceId))
            return Forbid();

        _db.IrrigationSchedules.Remove(existing);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    public static string? NormalizeDaysOfWeek(string raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var days = new SortedSet<int>();
        foreach (var part in raw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            if (!int.TryParse(part, out var day) || day < 1 || day > 7)
                return null;
            days.Add(day);
        }
        return days.Count == 0 ? null : string.Join(',', days);
    }

    private async Task<bool> CanAccessDeviceAsync(int sensorDeviceId)
    {
        if (User.IsInRole("Admin"))
            return await _db.SensorDevices.AsNoTracking().AnyAsync(d => d.Id == sensorDeviceId);
        return TryGetUserId(out var userId) && await _ownership.OwnsSensorDeviceAsync(sensorDeviceId, userId);
    }

    private bool TryGetUserId(out int userId) =>
        int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);

    private static IrrigationScheduleDto Map(IrrigationSchedule s) => new(
        s.Id,
        s.SensorDeviceId,
        s.SensorDevice?.Name ?? string.Empty,
        s.Name,
        s.DaysOfWeek,
        s.StartTimeLocal,
        s.DurationSeconds,
        s.MaxSoilMoisturePercent,
        s.SkipIfRainProbabilityAtLeast,
        s.IsEnabled,
        s.LastTriggeredDateLocal,
        s.LastRunStatus,
        s.CreatedAt);
}
