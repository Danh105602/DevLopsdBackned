using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;
using WebApplication1.Services;
using static WebApplication1.DTOs.FileUploadDbDto;

namespace WebApplication1.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class FilesController : ControllerBase
    {
        private readonly IFileService _fileService;
        private readonly IPestIncidentService _pestIncidents;
        private readonly IOwnershipService _ownership;

        public FilesController(IFileService fileService, IPestIncidentService pestIncidents, IOwnershipService ownership)
        {
            _fileService = fileService;
            _pestIncidents = pestIncidents;
            _ownership = ownership;
        }

        [HttpGet]
        [Authorize]
        public async Task<IActionResult> GetAll()
        {
            return Ok(await _fileService.GetAllAsync());
        }

        [HttpDelete("{id:int}")]
        [Authorize]
        public async Task<IActionResult> Delete(int id)
        {
            var access = await _pestIncidents.GetAttachmentAccessAsync(id);
            if (access.IsAttached)
            {
                return Conflict(new { message = "Tệp đang được đính kèm vào sự cố sâu bệnh nên không thể xóa trực tiếp." });
            }

            var deleted = await _fileService.DeleteAsync(id);
            return deleted ? NoContent() : NotFound(new { message = "Không tìm thấy tệp cần xóa." });
        }

        [HttpPost("upload")]
        [Authorize]
        [Consumes("multipart/form-data")]
        public async Task<IActionResult> Upload([FromForm] UploadFileDto dto)
        {
            try
            {
                var result = await _fileService.UploadFileAsync(dto.File);
                return Ok(result);
            }
            catch (ArgumentException ex)
            {
                return BadRequest(ex.Message);
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(ex.Message);
            }
        }

        // Keep the original URL working and also expose an explicit download URL.
        [HttpGet("{id:int}")]
        [HttpGet("download/{id:int}")]
        public async Task<IActionResult> Download(int id)
        {
            var access = await _pestIncidents.GetAttachmentAccessAsync(id);
            if (access.IsAttached)
            {
                if (User.Identity?.IsAuthenticated != true) return Unauthorized();
                if (!User.IsInRole("Admin"))
                {
                    var claim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                    if (!int.TryParse(claim, out var userId) || !access.PlantingId.HasValue ||
                        !await _ownership.OwnsPlantingAsync(access.PlantingId.Value, userId))
                        return Forbid();
                }
            }
            var fileDto = await _fileService.GetFileForDownloadAsync(id);

            if (fileDto == null)
                return NotFound("Không tìm thấy file yêu cầu.");

            var contentType = string.IsNullOrWhiteSpace(fileDto.ContentType)
                ? "application/octet-stream"
                : fileDto.ContentType;

            return File(fileDto.Content, contentType, fileDto.FileName);
        }
    }
}
