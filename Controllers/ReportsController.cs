using System.Security.Claims;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WebApplication1.Authorization;
using WebApplication1.Data;
using WebApplication1.Services;

namespace WebApplication1.Controllers;

[ApiController]
[Route("api/reports")]
[Authorize]
public sealed class ReportsController : ControllerBase
{
    private const string ExcelMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private readonly AppDbContext _db;
    private readonly IOwnershipService _ownership;

    public ReportsController(AppDbContext db, IOwnershipService ownership)
    {
        _db = db;
        _ownership = ownership;
    }

    [HttpGet("harvests/export")]
    [Authorize(Policy = Permissions.HarvestRead)]
    public async Task<IActionResult> ExportHarvests([FromQuery] int? farmId, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var isAdmin = User.IsInRole("Admin");
        if (!isAdmin && farmId.HasValue && !await _ownership.OwnsFarmAsync(farmId.Value, userId))
            return Forbid();

        var query = _db.Harvests.AsNoTracking().AsQueryable();
        if (!isAdmin) query = query.Where(h => h.Planting!.Field!.Farm!.OwnerId == userId);
        if (farmId.HasValue) query = query.Where(h => h.Planting!.Field!.FarmId == farmId.Value);

        var rows = await query
            .OrderByDescending(h => h.HarvestDate)
            .Select(h => new
            {
                h.Id,
                FarmName = h.Planting!.Field!.Farm!.Name,
                FieldName = h.Planting.Field.Name,
                CropName = h.Planting.Crop!.Name,
                h.Planting.PlantingDate,
                h.HarvestDate,
                h.QuantityKg,
                h.Quality,
                h.Notes
            })
            .ToListAsync(cancellationToken);

        using var wb = new XLWorkbook();
        var summary = wb.Worksheets.Add("Tổng hợp");
        summary.Cell("A1").Value = "BÁO CÁO SẢN LƯỢNG THU HOẠCH — SMARTFARM";
        summary.Cell("A1").Style.Font.Bold = true;
        summary.Cell("A1").Style.Font.FontSize = 14;
        summary.Cell("A2").Value = $"Ngày xuất: {DateTime.UtcNow.AddHours(7):dd/MM/yyyy HH:mm} (GMT+7)";
        summary.Cell("A4").Value = "Tổng số lần thu hoạch";
        summary.Cell("B4").Value = rows.Count;
        summary.Cell("A5").Value = "Tổng sản lượng (kg)";
        summary.Cell("B5").Value = rows.Sum(r => r.QuantityKg);
        summary.Cell("B5").Style.NumberFormat.Format = "#,##0.0";

        summary.Cell("A7").Value = "Cây trồng";
        summary.Cell("B7").Value = "Số lần thu";
        summary.Cell("C7").Value = "Tổng sản lượng (kg)";
        StyleHeader(summary.Range("A7:C7"));

        var byCrop = rows.GroupBy(r => r.CropName).OrderByDescending(g => g.Sum(x => x.QuantityKg)).ToList();
        for (var i = 0; i < byCrop.Count; i++)
        {
            var r = i + 8;
            summary.Cell(r, 1).Value = byCrop[i].Key;
            summary.Cell(r, 2).Value = byCrop[i].Count();
            summary.Cell(r, 3).Value = byCrop[i].Sum(x => x.QuantityKg);
            summary.Cell(r, 3).Style.NumberFormat.Format = "#,##0.0";
        }
        summary.Columns().AdjustToContents();

        var detail = wb.Worksheets.Add("Chi tiết thu hoạch");
        string[] headers = ["Mã lô", "Nông trại", "Thửa ruộng", "Cây trồng", "Ngày gieo", "Ngày thu hoạch", "Sản lượng (kg)", "Phân loại", "Ghi chú"];
        for (var c = 0; c < headers.Length; c++) detail.Cell(1, c + 1).Value = headers[c];
        StyleHeader(detail.Range(1, 1, 1, headers.Length));

        for (var i = 0; i < rows.Count; i++)
        {
            var r = i + 2;
            var item = rows[i];
            detail.Cell(r, 1).Value = $"SF-H{item.Id:D5}";
            detail.Cell(r, 2).Value = item.FarmName;
            detail.Cell(r, 3).Value = item.FieldName;
            detail.Cell(r, 4).Value = item.CropName;
            detail.Cell(r, 5).Value = item.PlantingDate.ToString("dd/MM/yyyy");
            detail.Cell(r, 6).Value = item.HarvestDate.ToString("dd/MM/yyyy");
            detail.Cell(r, 7).Value = item.QuantityKg;
            detail.Cell(r, 7).Style.NumberFormat.Format = "#,##0.0";
            detail.Cell(r, 8).Value = item.Quality ?? "";
            detail.Cell(r, 9).Value = item.Notes ?? "";
        }
        detail.Columns().AdjustToContents();

        return ToExcelResult(wb, $"SmartFarm_ThuHoach_{DateTime.UtcNow.AddHours(7):yyyyMMdd}.xlsx");
    }

    [HttpGet("finance/export")]
    [Authorize(Policy = Permissions.FinanceRead)]
    public async Task<IActionResult> ExportFinance([FromQuery] int? farmId, CancellationToken cancellationToken)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var isAdmin = User.IsInRole("Admin");
        if (!isAdmin && farmId.HasValue && !await _ownership.OwnsFarmAsync(farmId.Value, userId))
            return Forbid();

        var expQuery = _db.FarmExpenses.AsNoTracking().AsQueryable();
        var revQuery = _db.FarmRevenues.AsNoTracking().AsQueryable();
        if (!isAdmin)
        {
            expQuery = expQuery.Where(x => x.Farm!.OwnerId == userId);
            revQuery = revQuery.Where(x => x.Farm!.OwnerId == userId);
        }
        if (farmId.HasValue)
        {
            expQuery = expQuery.Where(x => x.FarmId == farmId.Value);
            revQuery = revQuery.Where(x => x.FarmId == farmId.Value);
        }

        var expenses = await expQuery.OrderByDescending(x => x.ExpenseDate)
            .Select(x => new { x.Id, FarmName = x.Farm!.Name, x.Category, x.Description, x.Amount, x.ExpenseDate, x.Notes })
            .ToListAsync(cancellationToken);
        var revenues = await revQuery.OrderByDescending(x => x.RevenueDate)
            .Select(x => new { x.Id, FarmName = x.Farm!.Name, x.Description, x.QuantityKg, x.UnitPricePerKg, x.Amount, x.RevenueDate, x.Notes })
            .ToListAsync(cancellationToken);

        var totalCost = expenses.Sum(x => x.Amount);
        var totalRevenue = revenues.Sum(x => x.Amount);
        var profit = totalRevenue - totalCost;
        var roi = totalCost > 0 ? Math.Round(profit / totalCost * 100m, 2) : (decimal?)null;

        using var wb = new XLWorkbook();
        var overview = wb.Worksheets.Add("Tổng quan tài chính");
        overview.Cell("A1").Value = "BÁO CÁO TÀI CHÍNH NÔNG TRẠI — SMARTFARM";
        overview.Cell("A1").Style.Font.Bold = true;
        overview.Cell("A1").Style.Font.FontSize = 14;
        overview.Cell("A2").Value = $"Ngày xuất: {DateTime.UtcNow.AddHours(7):dd/MM/yyyy HH:mm} (GMT+7)";

        overview.Cell("A4").Value = "Tổng doanh thu (VND)";
        overview.Cell("B4").Value = totalRevenue;
        overview.Cell("A5").Value = "Tổng chi phí (VND)";
        overview.Cell("B5").Value = totalCost;
        overview.Cell("A6").Value = "Lợi nhuận ròng (VND)";
        overview.Cell("B6").Value = profit;
        overview.Cell("A7").Value = "ROI (%)";
        overview.Cell("B7").Value = roi.HasValue ? $"{roi.Value:0.##}%" : "N/A";
        overview.Range("B4:B6").Style.NumberFormat.Format = "#,##0";
        overview.Range("A4:A7").Style.Font.Bold = true;
        overview.Columns().AdjustToContents();

        var revSheet = wb.Worksheets.Add("Doanh thu");
        string[] revHeaders = ["ID", "Nông trại", "Mô tả", "Sản lượng (kg)", "Đơn giá (VND/kg)", "Thành tiền (VND)", "Ngày ghi nhận", "Ghi chú"];
        for (var c = 0; c < revHeaders.Length; c++) revSheet.Cell(1, c + 1).Value = revHeaders[c];
        StyleHeader(revSheet.Range(1, 1, 1, revHeaders.Length));
        for (var i = 0; i < revenues.Count; i++)
        {
            var r = i + 2;
            var x = revenues[i];
            revSheet.Cell(r, 1).Value = x.Id;
            revSheet.Cell(r, 2).Value = x.FarmName;
            revSheet.Cell(r, 3).Value = x.Description;
            revSheet.Cell(r, 4).Value = x.QuantityKg;
            revSheet.Cell(r, 5).Value = x.UnitPricePerKg;
            revSheet.Cell(r, 6).Value = x.Amount;
            revSheet.Cell(r, 5).Style.NumberFormat.Format = "#,##0";
            revSheet.Cell(r, 6).Style.NumberFormat.Format = "#,##0";
            revSheet.Cell(r, 7).Value = x.RevenueDate.ToString("dd/MM/yyyy");
            revSheet.Cell(r, 8).Value = x.Notes ?? "";
        }
        revSheet.Columns().AdjustToContents();

        var expSheet = wb.Worksheets.Add("Chi phí");
        string[] expHeaders = ["ID", "Nông trại", "Hạng mục", "Mô tả", "Số tiền (VND)", "Ngày chi", "Ghi chú"];
        for (var c = 0; c < expHeaders.Length; c++) expSheet.Cell(1, c + 1).Value = expHeaders[c];
        StyleHeader(expSheet.Range(1, 1, 1, expHeaders.Length));
        for (var i = 0; i < expenses.Count; i++)
        {
            var r = i + 2;
            var x = expenses[i];
            expSheet.Cell(r, 1).Value = x.Id;
            expSheet.Cell(r, 2).Value = x.FarmName;
            expSheet.Cell(r, 3).Value = x.Category;
            expSheet.Cell(r, 4).Value = x.Description;
            expSheet.Cell(r, 5).Value = x.Amount;
            expSheet.Cell(r, 5).Style.NumberFormat.Format = "#,##0";
            expSheet.Cell(r, 6).Value = x.ExpenseDate.ToString("dd/MM/yyyy");
            expSheet.Cell(r, 7).Value = x.Notes ?? "";
        }
        expSheet.Columns().AdjustToContents();

        return ToExcelResult(wb, $"SmartFarm_TaiChinh_{DateTime.UtcNow.AddHours(7):yyyyMMdd}.xlsx");
    }

    [HttpGet("sensors/{deviceId:int}/export")]
    [Authorize(Policy = Permissions.SensorReadingRead)]
    public async Task<IActionResult> ExportSensorReadings(int deviceId, [FromQuery] int days = 7, CancellationToken cancellationToken = default)
    {
        if (!TryGetUserId(out var userId)) return Unauthorized();
        var device = await _db.SensorDevices.AsNoTracking()
            .Include(d => d.Field).ThenInclude(f => f!.Farm)
            .FirstOrDefaultAsync(d => d.Id == deviceId, cancellationToken);
        if (device is null) return NotFound();
        if (!User.IsInRole("Admin") && !await _ownership.OwnsFieldAsync(device.FieldId, userId))
            return Forbid();

        var safeDays = Math.Clamp(days, 1, 90);
        var fromUtc = DateTime.UtcNow.AddDays(-safeDays);
        var readings = await _db.SensorReadings.AsNoTracking()
            .Where(r => r.SensorDeviceId == deviceId && r.MeasuredAtUtc >= fromUtc)
            .OrderByDescending(r => r.MeasuredAtUtc)
            .Take(5000)
            .ToListAsync(cancellationToken);

        using var wb = new XLWorkbook();
        var sheet = wb.Worksheets.Add("Nhật ký cảm biến");
        sheet.Cell("A1").Value = $"NHẬT KÝ CẢM BIẾN IOT — {device.Name} ({device.DeviceCode})";
        sheet.Cell("A1").Style.Font.Bold = true;
        sheet.Cell("A1").Style.Font.FontSize = 13;
        sheet.Cell("A2").Value = $"Thửa ruộng: {device.Field?.Name} · Nông trại: {device.Field?.Farm?.Name} · {safeDays} ngày gần nhất";

        string[] headers = ["Thời gian (GMT+7)", "Nhiệt độ (°C)", "Độ ẩm KK (%)", "Độ ẩm đất (%)", "Độ pH", "Ánh sáng (lux)", "MessageId"];
        for (var c = 0; c < headers.Length; c++) sheet.Cell(4, c + 1).Value = headers[c];
        StyleHeader(sheet.Range(4, 1, 4, headers.Length));

        for (var i = 0; i < readings.Count; i++)
        {
            var r = i + 5;
            var item = readings[i];
            sheet.Cell(r, 1).Value = item.MeasuredAtUtc.AddHours(7).ToString("dd/MM/yyyy HH:mm:ss");
            if (item.TemperatureC.HasValue) sheet.Cell(r, 2).Value = item.TemperatureC.Value;
            if (item.AirHumidityPercent.HasValue) sheet.Cell(r, 3).Value = item.AirHumidityPercent.Value;
            if (item.SoilMoisturePercent.HasValue) sheet.Cell(r, 4).Value = item.SoilMoisturePercent.Value;
            if (item.PH.HasValue) sheet.Cell(r, 5).Value = item.PH.Value;
            if (item.LightLux.HasValue) sheet.Cell(r, 6).Value = item.LightLux.Value;
            sheet.Cell(r, 7).Value = item.MessageId;
        }
        sheet.Columns().AdjustToContents();

        var safeCode = string.Concat(device.DeviceCode.Where(ch => char.IsLetterOrDigit(ch) || ch is '-' or '_'));
        return ToExcelResult(wb, $"SmartFarm_IoT_{safeCode}_{DateTime.UtcNow.AddHours(7):yyyyMMdd}.xlsx");
    }

    private static void StyleHeader(IXLRange range)
    {
        range.Style.Font.Bold = true;
        range.Style.Font.FontColor = XLColor.White;
        range.Style.Fill.BackgroundColor = XLColor.FromHtml("#355E40");
        range.Style.Alignment.Horizontal = XLAlignmentHorizontalValues.Center;
    }

    private FileContentResult ToExcelResult(XLWorkbook wb, string fileName)
    {
        using var ms = new MemoryStream();
        wb.SaveAs(ms);
        return File(ms.ToArray(), ExcelMime, fileName);
    }

    private bool TryGetUserId(out int userId) =>
        int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);
}
