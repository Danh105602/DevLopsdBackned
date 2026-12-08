
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WebApplication1.DTOs;
using WebApplication1.Services;

namespace WebApplication1.Controllers
{
    [ApiController]
    [Route("api/auth")]
    public class AuthController : ControllerBase
    {
        private readonly IUserService _service;

        public AuthController(IUserService service)
        {
            _service = service;
        }

        // REGISTER
        [HttpPost("register")]
        public async Task<IActionResult> Register(UserRegister dto)
        {
            return Ok(await _service.Register(dto));
        }

        // LOGIN
        [HttpPost("login")]
        public async Task<IActionResult> Login(UserLogin dto)
        {
            var result = await _service.Login(dto);

            if (result == null)
                return Unauthorized("Invalid username or password.");

            return Ok(result);
        }

        // REFRESH TOKEN
        [HttpPost("refresh")]
        public async Task<IActionResult> Refresh(
            RefreshTokenRequest dto)
        {
            var result = await _service.RefreshToken(dto);

            if (result == null)
                return Unauthorized("Refresh Token không hợp lệ hoặc đã hết hạn.");

            return Ok(result);
        }

        // LOGOUT
        [HttpPost("logout")]
        public async Task<IActionResult> Logout(
            RefreshTokenRequest dto)
        {
            var result = await _service.Logout(dto);

            if (!result)
                return BadRequest("Refresh Token không hợp lệ hoặc đã bị thu hồi.");

            return Ok(new
            {
                message = "Logout thành công."
            });
        }

        [HttpPost("change-password")]
        [Authorize]
        public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest dto)
        {
            if (!TryGetUserId(out var userId)) return Unauthorized();
            var (success, message) = await _service.ChangePasswordAsync(userId, dto);
            return success ? Ok(new { message }) : BadRequest(new { message });
        }

        [HttpGet("sessions")]
        [Authorize]
        public async Task<IActionResult> GetSessions()
        {
            if (!TryGetUserId(out var userId)) return Unauthorized();
            return Ok(await _service.GetSessionsAsync(userId));
        }

        [HttpDelete("sessions/{id:int}")]
        [Authorize]
        public async Task<IActionResult> RevokeSession(int id)
        {
            if (!TryGetUserId(out var userId)) return Unauthorized();
            var revoked = await _service.RevokeSessionAsync(userId, id);
            return revoked ? Ok(new { message = "Đã thu hồi phiên đăng nhập." }) : NotFound(new { message = "Không tìm thấy phiên đăng nhập." });
        }

        [HttpPost("sessions/revoke-all")]
        [Authorize]
        public async Task<IActionResult> RevokeAllSessions()
        {
            if (!TryGetUserId(out var userId)) return Unauthorized();
            var count = await _service.RevokeAllSessionsAsync(userId);
            return Ok(new { revokedCount = count, message = $"Đã thu hồi {count} phiên đăng nhập đang hoạt động." });
        }

        private bool TryGetUserId(out int userId) =>
            int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out userId);
    }
}
