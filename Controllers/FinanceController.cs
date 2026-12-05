using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WebApplication1.Authorization;
using WebApplication1.Data;
using WebApplication1.DTOs.Finance;
using WebApplication1.Models;
using WebApplication1.Services;

namespace WebApplication1.Controllers;

[ApiController]
[Route("api/finance")]
[Authorize]
public sealed class FinanceController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IOwnershipService _ownership;

    public FinanceController(AppDbContext db, IOwnershipService ownership)
    {
        _db = db;
        _ownership = ownership;
    }

    [HttpGet("categories")]
    [Authorize(Policy = Permissions.FinanceRead)]
    public ActionResult<IReadOnlyList<ExpenseCategoryDto>> Categories() => Ok(new[]
    {
        new ExpenseCategoryDto(ExpenseCategories.Seeds, "Hạt giống"),
        new ExpenseCategoryDto(ExpenseCategories.Fertilizer, "Phân bón"),
        new ExpenseCategoryDto(ExpenseCategories.Pesticides, "Thuốc bảo vệ thực vật"),
        new ExpenseCategoryDto(ExpenseCategories.Labor, "Nhân công"),
        new ExpenseCategoryDto(ExpenseCategories.Irrigation, "Tưới tiêu"),
        new ExpenseCategoryDto(ExpenseCategories.Transport, "Vận chuyển"),
        new ExpenseCategoryDto(ExpenseCategories.Other, "Khác")
    });

    [HttpGet("expenses")]
    [Authorize(Policy = Permissions.FinanceRead)]
    public async Task<IActionResult> GetExpenses([FromQuery] int? farmId, [FromQuery] int? plantingId)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var query = _db.FarmExpenses.AsNoTracking().AsQueryable();
        if (!User.IsInRole("Admin")) query = query.Where(x => x.Farm!.OwnerId == userId);
        if (farmId.HasValue) query = query.Where(x => x.FarmId == farmId.Value);
        if (plantingId.HasValue) query = query.Where(x => x.PlantingId == plantingId.Value);
        return Ok(await query.OrderByDescending(x => x.ExpenseDate).Select(x => new FarmExpenseDto(
            x.Id, x.FarmId, x.PlantingId, x.Category, x.Description, x.Amount, x.ExpenseDate, x.Notes)).ToListAsync());
    }

    [HttpGet("expenses/{id:int}")]
    [Authorize(Policy = Permissions.FinanceRead)]
    public async Task<IActionResult> GetExpense(int id)
    {
        var item = await _db.FarmExpenses.AsNoTracking().Include(x => x.Farm).FirstOrDefaultAsync(x => x.Id == id);
        if (item is null) return NotFound();
        return CanAccessFarm(item.Farm!.OwnerId) ? Ok(Map(item)) : Forbid();
    }

    [HttpPost("expenses")]
    [Authorize(Policy = Permissions.FinanceWrite)]
    public async Task<IActionResult> CreateExpense([FromBody] FarmExpenseCreateDto dto)
    {
        if (!ExpenseCategories.All.Contains(dto.Category)) return BadRequest(new { message = "Unknown expense category." });
        var error = await ValidateFarmAndPlanting(dto.FarmId, dto.PlantingId);
        if (error is not null) return error;
        var item = new FarmExpense
        {
            FarmId = dto.FarmId, PlantingId = dto.PlantingId, Category = dto.Category,
            Description = dto.Description.Trim(), Amount = dto.Amount, ExpenseDate = dto.ExpenseDate,
            Notes = dto.Notes?.Trim()
        };
        _db.FarmExpenses.Add(item);
        await _db.SaveChangesAsync();
        return Created($"/api/finance/expenses/{item.Id}", Map(item));
    }

    [HttpPut("expenses/{id:int}")]
    [Authorize(Policy = Permissions.FinanceWrite)]
    public async Task<IActionResult> UpdateExpense(int id, [FromBody] FarmExpenseCreateDto dto)
    {
        var item = await _db.FarmExpenses.Include(x => x.Farm).FirstOrDefaultAsync(x => x.Id == id);
        if (item is null) return NotFound();
        if (!CanAccessFarm(item.Farm!.OwnerId)) return Forbid();
        if (!ExpenseCategories.All.Contains(dto.Category)) return BadRequest(new { message = "Unknown expense category." });
        var error = await ValidateFarmAndPlanting(dto.FarmId, dto.PlantingId);
        if (error is not null) return error;
        item.FarmId = dto.FarmId; item.PlantingId = dto.PlantingId; item.Category = dto.Category;
        item.Description = dto.Description.Trim(); item.Amount = dto.Amount; item.ExpenseDate = dto.ExpenseDate;
        item.Notes = dto.Notes?.Trim();
        await _db.SaveChangesAsync();
        return Ok(Map(item));
    }

    [HttpDelete("expenses/{id:int}")]
    [Authorize(Policy = Permissions.FinanceWrite)]
    public async Task<IActionResult> DeleteExpense(int id)
    {
        var item = await _db.FarmExpenses.Include(x => x.Farm).FirstOrDefaultAsync(x => x.Id == id);
        if (item is null) return NotFound();
        if (!CanAccessFarm(item.Farm!.OwnerId)) return Forbid();
        _db.FarmExpenses.Remove(item);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    [HttpGet("revenues")]
    [Authorize(Policy = Permissions.FinanceRead)]
    public async Task<IActionResult> GetRevenues([FromQuery] int? farmId, [FromQuery] int? plantingId)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var query = _db.FarmRevenues.AsNoTracking().AsQueryable();
        if (!User.IsInRole("Admin")) query = query.Where(x => x.Farm!.OwnerId == userId);
        if (farmId.HasValue) query = query.Where(x => x.FarmId == farmId.Value);
        if (plantingId.HasValue) query = query.Where(x => x.PlantingId == plantingId.Value);
        return Ok(await query.OrderByDescending(x => x.RevenueDate).Select(x => new FarmRevenueDto(
            x.Id, x.FarmId, x.PlantingId, x.HarvestId, x.Description, x.QuantityKg,
            x.UnitPricePerKg, x.Amount, x.RevenueDate, x.Notes)).ToListAsync());
    }

    [HttpGet("revenues/{id:int}")]
    [Authorize(Policy = Permissions.FinanceRead)]
    public async Task<IActionResult> GetRevenue(int id)
    {
        var item = await _db.FarmRevenues.AsNoTracking().Include(x => x.Farm).FirstOrDefaultAsync(x => x.Id == id);
        if (item is null) return NotFound();
        return CanAccessFarm(item.Farm!.OwnerId) ? Ok(Map(item)) : Forbid();
    }

    [HttpPost("revenues")]
    [Authorize(Policy = Permissions.FinanceWrite)]
    public async Task<IActionResult> CreateRevenue([FromBody] FarmRevenueCreateDto dto)
    {
        var error = await ValidateFarmPlantingHarvest(dto.FarmId, dto.PlantingId, dto.HarvestId);
        if (error is not null) return error;
        var item = new FarmRevenue
        {
            FarmId = dto.FarmId, PlantingId = dto.PlantingId, HarvestId = dto.HarvestId,
            Description = dto.Description.Trim(), QuantityKg = dto.QuantityKg,
            UnitPricePerKg = dto.UnitPricePerKg, Amount = decimal.Round(dto.QuantityKg * dto.UnitPricePerKg, 2),
            RevenueDate = dto.RevenueDate, Notes = dto.Notes?.Trim()
        };
        _db.FarmRevenues.Add(item);
        await _db.SaveChangesAsync();
        return Created($"/api/finance/revenues/{item.Id}", Map(item));
    }

    [HttpPut("revenues/{id:int}")]
    [Authorize(Policy = Permissions.FinanceWrite)]
    public async Task<IActionResult> UpdateRevenue(int id, [FromBody] FarmRevenueCreateDto dto)
    {
        var item = await _db.FarmRevenues.Include(x => x.Farm).FirstOrDefaultAsync(x => x.Id == id);
        if (item is null) return NotFound();
        if (!CanAccessFarm(item.Farm!.OwnerId)) return Forbid();
        var error = await ValidateFarmPlantingHarvest(dto.FarmId, dto.PlantingId, dto.HarvestId);
        if (error is not null) return error;
        item.FarmId = dto.FarmId; item.PlantingId = dto.PlantingId; item.HarvestId = dto.HarvestId;
        item.Description = dto.Description.Trim(); item.QuantityKg = dto.QuantityKg;
        item.UnitPricePerKg = dto.UnitPricePerKg; item.Amount = decimal.Round(dto.QuantityKg * dto.UnitPricePerKg, 2);
        item.RevenueDate = dto.RevenueDate; item.Notes = dto.Notes?.Trim();
        await _db.SaveChangesAsync();
        return Ok(Map(item));
    }

    [HttpDelete("revenues/{id:int}")]
    [Authorize(Policy = Permissions.FinanceWrite)]
    public async Task<IActionResult> DeleteRevenue(int id)
    {
        var item = await _db.FarmRevenues.Include(x => x.Farm).FirstOrDefaultAsync(x => x.Id == id);
        if (item is null) return NotFound();
        if (!CanAccessFarm(item.Farm!.OwnerId)) return Forbid();
        _db.FarmRevenues.Remove(item);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    [HttpGet("report")]
    [Authorize(Policy = Permissions.FinanceRead)]
    public async Task<IActionResult> Report([FromQuery] int farmId, [FromQuery] int? plantingId,
        [FromQuery] DateTime? from, [FromQuery] DateTime? to)
    {
        if (!await CanAccessFarmAsync(farmId)) return Forbid();
        if (plantingId.HasValue && !await PlantingMatchesFarm(plantingId.Value, farmId)) return BadRequest(new { message = "Planting does not belong to this farm." });
        if (from.HasValue && to.HasValue && from > to) return BadRequest(new { message = "The start date must be before the end date." });
        var expenses = _db.FarmExpenses.AsNoTracking().Where(x => x.FarmId == farmId && (!plantingId.HasValue || x.PlantingId == plantingId));
        var revenues = _db.FarmRevenues.AsNoTracking().Where(x => x.FarmId == farmId && (!plantingId.HasValue || x.PlantingId == plantingId));
        if (from.HasValue) { expenses = expenses.Where(x => x.ExpenseDate >= from); revenues = revenues.Where(x => x.RevenueDate >= from); }
        if (to.HasValue) { expenses = expenses.Where(x => x.ExpenseDate < to.Value.Date.AddDays(1)); revenues = revenues.Where(x => x.RevenueDate < to.Value.Date.AddDays(1)); }
        var expenseRows = await expenses.ToListAsync();
        var revenueRows = await revenues.Include(x => x.Planting!).ThenInclude(x => x.Crop).ToListAsync();
        var cost = expenseRows.Sum(x => x.Amount);
        var revenue = revenueRows.Sum(x => x.Amount);
        return Ok(new FinancialReportDto(farmId, plantingId, from, to, cost, revenue, revenue - cost,
            cost > 0 ? decimal.Round((revenue - cost) / cost * 100, 2) : null,
            expenseRows.GroupBy(x => x.Category).Select(g => new CategoryTotalDto(g.Key, g.Sum(x => x.Amount))).OrderByDescending(x => x.Amount).ToList(),
            revenueRows.GroupBy(x => x.Planting?.Crop?.Name ?? "Chưa gắn với vụ mùa").Select(g => new CategoryTotalDto(g.Key, g.Sum(x => x.Amount))).OrderByDescending(x => x.Amount).ToList()));
    }

    [HttpPost("scenario")]
    [Authorize(Policy = Permissions.YieldPredictionRead)]
    public async Task<IActionResult> Scenario([FromBody] FinancialScenarioDto dto)
    {
        var planting = await _db.Plantings.Include(x => x.Field).ThenInclude(x => x!.Farm)
            .FirstOrDefaultAsync(x => x.Id == dto.PlantingId);
        if (planting is null) return NotFound();
        if (!CanAccessFarm(planting.Field!.Farm!.OwnerId)) return Forbid();
        var prediction = await _db.YieldPredictions.AsNoTracking().Where(x => x.PlantingId == dto.PlantingId)
            .OrderByDescending(x => x.GeneratedAtUtc).FirstOrDefaultAsync();
        if (prediction?.PredictedQuantityKg is not decimal quantity)
            return Ok(new FinancialScenarioResultDto(dto.PlantingId, null, dto.UnitPricePerKg, null, dto.EstimatedCost, null, true, "Yield forecast is unavailable until enough real harvest seasons exist."));
        var expectedRevenue = decimal.Round(quantity * dto.UnitPricePerKg, 2);
        return Ok(new FinancialScenarioResultDto(dto.PlantingId, quantity, dto.UnitPricePerKg, expectedRevenue,
            dto.EstimatedCost, expectedRevenue - dto.EstimatedCost, true, "Scenario only; this is not actual revenue or profit."));
    }

    private async Task<IActionResult?> ValidateFarmAndPlanting(int farmId, int? plantingId)
    {
        if (!await CanAccessFarmAsync(farmId)) return Forbid();
        if (plantingId.HasValue && !await PlantingMatchesFarm(plantingId.Value, farmId)) return BadRequest(new { message = "Planting does not belong to this farm." });
        return null;
    }

    private async Task<IActionResult?> ValidateFarmPlantingHarvest(int farmId, int? plantingId, int? harvestId)
    {
        var error = await ValidateFarmAndPlanting(farmId, plantingId);
        if (error is not null) return error;
        if (harvestId.HasValue)
        {
            var harvest = await _db.Harvests.AsNoTracking().Where(x => x.Id == harvestId)
                .Select(x => new { x.PlantingId, FarmId = x.Planting!.Field!.FarmId }).FirstOrDefaultAsync();
            if (harvest is null || harvest.FarmId != farmId || (plantingId.HasValue && plantingId != harvest.PlantingId))
                return BadRequest(new { message = "Harvest does not belong to the selected farm and planting." });
        }
        return null;
    }

    private Task<bool> PlantingMatchesFarm(int plantingId, int farmId) => _db.Plantings.AsNoTracking()
        .AnyAsync(x => x.Id == plantingId && x.Field!.FarmId == farmId);
    private async Task<bool> CanAccessFarmAsync(int farmId)
    {
        if (User.IsInRole("Admin")) return await _db.Farms.AsNoTracking().AnyAsync(x => x.Id == farmId);
        return TryGetUserId(out var userId) && await _db.Farms.AsNoTracking().AnyAsync(x => x.Id == farmId && x.OwnerId == userId);
    }
    private bool CanAccessFarm(int ownerId) => User.IsInRole("Admin") || (TryGetUserId(out var userId) && ownerId == userId);
    private bool TryGetUserId(out int userId) => int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);
    private static FarmExpenseDto Map(FarmExpense x) => new(x.Id, x.FarmId, x.PlantingId, x.Category, x.Description, x.Amount, x.ExpenseDate, x.Notes);
    private static FarmRevenueDto Map(FarmRevenue x) => new(x.Id, x.FarmId, x.PlantingId, x.HarvestId, x.Description, x.QuantityKg, x.UnitPricePerKg, x.Amount, x.RevenueDate, x.Notes);
}
