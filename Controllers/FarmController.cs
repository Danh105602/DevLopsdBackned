using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

using WebApplication1.Authorization;
using WebApplication1.Models;
using WebApplication1.Services;
using WebApplication1.DTOs.Farm;

namespace WebApplication1.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class FarmController : ControllerBase
    {
        private readonly IFarmService _service;
        private readonly IWeatherService _weatherService;

        public FarmController(IFarmService service, IWeatherService weatherService)
        {
            _service = service;
            _weatherService = weatherService;
        }

        // GET: api/Farm
        [HttpGet]
        [Authorize(Policy = Permissions.FarmRead)]
        public async Task<IActionResult> GetAll()
        {
            var farms = await _service.GetAllAsync();

            var result = farms.Select(MapFarm).ToList();

            return Ok(result);
        }

        // GET: api/Farm/1
        [HttpGet("{id}")]
        [Authorize(Policy = Permissions.FarmRead)]
        public async Task<IActionResult> GetById(int id)
        {
            var farm = await _service.GetByIdAsync(id);

            if (farm == null)
            {
                return NotFound(new
                {
                    message = "Không tìm thấy trang trại"
                });
            }

            return Ok(MapFarm(farm));
        }

        // POST: api/Farm
        // Admin: chọn OwnerId tùy ý. Farmer: luôn là chính mình.
        [HttpPost]
        [Authorize(Policy = Permissions.FarmCreate)]
        public async Task<IActionResult> Create([FromBody] FarmCreateDto dto)
        {
            if (!TryGetUserId(out var userId))
                return Unauthorized();

            var address = (dto.Address ?? dto.Location)?.Trim();
            if (string.IsNullOrWhiteSpace(address)) return BadRequest(new { message = "Vui lòng nhập địa chỉ nông trại." });
            if (dto.Latitude is null || dto.Longitude is null) return BadRequest(new { message = "Vui lòng chọn vị trí chính xác trên bản đồ." });

            var farm = new Farm
            {
                Name = dto.Name,
                Location = address,
                Address = address,
                Latitude = dto.Latitude,
                Longitude = dto.Longitude,
                PlaceId = dto.PlaceId,
                Area = dto.Area,
                OwnerId = User.IsInRole("Admin") ? dto.OwnerId : userId
            };

            var createdFarm = await _service.CreateAsync(farm);

            return CreatedAtAction(
                nameof(GetById),
                new { id = createdFarm.Id },
                MapFarm(createdFarm));
        }

        // PUT: api/Farm/1
        // Admin: sửa tất cả. Farmer: chỉ sửa Farm của mình.
        [HttpPut("{id}")]
        [Authorize(Policy = Permissions.FarmUpdate)]
        public async Task<IActionResult> Update(int id, [FromBody] FarmCreateDto dto)
        {
            if (!TryGetUserId(out var userId))
                return Unauthorized();

            var isAdmin = User.IsInRole("Admin");

            var existing = await _service.GetByIdAsync(id);

            if (existing == null)
            {
                return NotFound(new
                {
                    message = "Không tìm thấy trang trại"
                });
            }

            if (!isAdmin && existing.OwnerId != userId)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    message = "Bạn không có quyền sửa trang trại này"
                });
            }

            var address = (dto.Address ?? dto.Location)?.Trim();
            if (string.IsNullOrWhiteSpace(address)) return BadRequest(new { message = "Vui lòng nhập địa chỉ nông trại." });
            if (dto.Latitude is null || dto.Longitude is null) return BadRequest(new { message = "Vui lòng chọn vị trí chính xác trên bản đồ." });

            var farm = new Farm
            {
                Name = dto.Name,
                Location = address,
                Address = address,
                Latitude = dto.Latitude,
                Longitude = dto.Longitude,
                PlaceId = dto.PlaceId,
                Area = dto.Area,
                OwnerId = isAdmin ? dto.OwnerId : existing.OwnerId
            };

            var updatedFarm = await _service.UpdateAsync(id, farm);

            if (updatedFarm == null)
            {
                return NotFound(new
                {
                    message = "Không tìm thấy trang trại"
                });
            }

            return Ok(MapFarm(updatedFarm));
        }

        // DELETE: api/Farm/1
        [HttpDelete("{id}")]
        [Authorize(Policy = Permissions.FarmDelete)]
        public async Task<IActionResult> Delete(int id)
        {
            var result = await _service.DeleteAsync(id);

            if (!result)
            {
                return NotFound(new
                {
                    message = "Không tìm thấy trang trại"
                });
            }

            return Ok(new
            {
                message = "Xóa trang trại thành công"
            });
        }

        // Lấy Id người dùng từ claim NameIdentifier trong JWT
        private bool TryGetUserId(out int userId)
        {
            return int.TryParse(
                User.FindFirstValue(ClaimTypes.NameIdentifier),
                out userId);
        }

        private async Task<(string? Location, IActionResult? Error)> ResolveLocationAsync(string? location, CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(location) || location.Trim().Length < 2)
                return (null, BadRequest(new { message = "Hãy nhập tên địa điểm thực tế, ví dụ xã, huyện hoặc tỉnh/thành phố." }));

            try
            {
                var resolved = await _weatherService.ValidateFarmLocationAsync(location, cancellationToken);
                return resolved is null
                    ? (null, BadRequest(new { message = "Không tìm thấy địa điểm này. Hãy chọn một địa điểm trong danh sách gợi ý." }))
                    : (resolved, null);
            }
            catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
            {
                return (null, StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Dịch vụ kiểm tra địa điểm phản hồi quá lâu. Vui lòng thử lại." }));
            }
            catch (HttpRequestException)
            {
                return (null, StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Không kết nối được dịch vụ kiểm tra địa điểm. Nông trại chưa được lưu, hãy thử lại." }));
            }
            catch (JsonException)
            {
                return (null, StatusCode(StatusCodes.Status503ServiceUnavailable, new { message = "Dữ liệu địa điểm nhận được không hợp lệ. Nông trại chưa được lưu." }));
            }
        }

        // Chuyển Entity Farm thành DTO an toàn
        private static FarmResponseDto MapFarm(Farm farm)
        {
            return new FarmResponseDto
            {
                Id = farm.Id,
                Name = farm.Name,
                Location = farm.Location,
                Address = string.IsNullOrWhiteSpace(farm.Address) ? farm.Location : farm.Address,
                Latitude = farm.Latitude,
                Longitude = farm.Longitude,
                PlaceId = farm.PlaceId,
                Area = farm.Area,
                OwnerId = farm.OwnerId,
                CreatedAt = farm.CreatedAt,

                Owner = farm.Owner == null ? null : new FarmOwnerDto
                {
                    Id = farm.Owner.Id,
                    Username = farm.Owner.Username,
                    Email = farm.Owner.Email,
                    FullName = farm.Owner.FullName,
                    Role = farm.Owner.Role
                },

                Fields = farm.Fields.Select(field => new FarmFieldDto
                {
                    Id = field.Id,
                    Name = field.Name,
                    FarmId = field.FarmId,
                    SoilType = field.SoilType,
                    Area = field.Area,
                    Description = field.Description
                }).ToList()
            };
        }
    }
}
