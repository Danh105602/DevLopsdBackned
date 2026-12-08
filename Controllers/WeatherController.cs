using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WebApplication1.Authorization;
using WebApplication1.Data;
using WebApplication1.Services;

namespace WebApplication1.Controllers;

[ApiController]
[Route("api/weather")]
[Authorize(Policy = Permissions.FarmRead)]
public sealed class WeatherController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IWeatherService _weatherService;

    public WeatherController(AppDbContext context, IWeatherService weatherService)
    {
        _context = context;
        _weatherService = weatherService;
    }

    [HttpGet("locations")]
    public async Task<IActionResult> SearchLocations([FromQuery] string query, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(query) || query.Trim().Length < 2)
            return Ok(Array.Empty<object>());
        try
        {
            return Ok(await _weatherService.SearchLocationsAsync(query, cancellationToken));
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Dịch vụ tìm địa điểm phản hồi quá lâu. Vui lòng thử lại." });
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Hiện không tìm được địa điểm. Vui lòng thử lại sau." });
        }
        catch (JsonException)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Dữ liệu địa điểm không hợp lệ. Vui lòng thử lại sau." });
        }
    }

    [HttpGet("reverse")]
    public async Task<IActionResult> ReverseGeocode([FromQuery] double latitude, [FromQuery] double longitude, CancellationToken cancellationToken)
    {
        if (latitude is < -90 or > 90 || longitude is < -180 or > 180)
            return BadRequest(new { message = "Tọa độ không hợp lệ." });
        try
        {
            var result = await _weatherService.ReverseGeocodeAsync(latitude, longitude, cancellationToken);
            return result is null ? NotFound() : Ok(result);
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Không lấy được địa chỉ từ vị trí đã chọn." });
        }
    }

    [HttpGet("farms/{farmId:int}")]
    public async Task<IActionResult> GetFarmWeather(int farmId, CancellationToken cancellationToken)
    {
        var farm = await _context.Farms
            .FirstOrDefaultAsync(item => item.Id == farmId, cancellationToken);
        if (farm is null) return NotFound(new { message = "Không tìm thấy nông trại." });

        if (!User.IsInRole("Admin"))
        {
            var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (!int.TryParse(userIdValue, out var userId)) return Unauthorized();
            if (farm.OwnerId != userId) return StatusCode(StatusCodes.Status403Forbidden, new { message = "Bạn không có quyền xem thời tiết của nông trại này." });
        }

        var locationText = !string.IsNullOrWhiteSpace(farm.Address) ? farm.Address : farm.Location;

        if (farm.Latitude is null || farm.Longitude is null)
        {
            if (string.IsNullOrWhiteSpace(locationText))
                return UnprocessableEntity(new { message = "Nông trại chưa có địa điểm. Hãy cập nhật địa điểm trong thông tin nông trại để xem thời tiết." });

            try
            {
                var matches = await _weatherService.SearchLocationsAsync(locationText, cancellationToken);
                var resolved = matches.FirstOrDefault();
                if (resolved is null)
                    return UnprocessableEntity(new { message = $"Chưa xác định được tọa độ từ địa chỉ \"{locationText}\". Hãy cập nhật lại địa điểm nông trại trên bản đồ." });

                farm.Latitude = resolved.Latitude;
                farm.Longitude = resolved.Longitude;
                if (string.IsNullOrWhiteSpace(farm.PlaceId)) farm.PlaceId = resolved.PlaceId;
                await _context.SaveChangesAsync(cancellationToken);
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
            {
                return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Không định vị được địa chỉ nông trại lúc này. Vui lòng thử lại sau." });
            }
        }

        try
        {
            var result = await _weatherService.GetFarmWeatherAsync(farm.Id, farm.Name, locationText, farm.Latitude.Value, farm.Longitude.Value, cancellationToken);
            if (result is null)
                return UnprocessableEntity(new { message = "Không xác định được vị trí từ địa điểm nông trại. Hãy nhập tỉnh, thành phố hoặc địa danh dễ nhận biết." });
            return Ok(result);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Dịch vụ thời tiết phản hồi quá lâu. Vui lòng thử lại." });
        }
        catch (HttpRequestException)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Hiện không kết nối được dịch vụ thời tiết. Vui lòng thử lại sau." });
        }
        catch (JsonException)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Dữ liệu thời tiết hiện không hợp lệ. Vui lòng thử lại sau." });
        }
    }
}
