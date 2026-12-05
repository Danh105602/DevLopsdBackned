using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WebApplication1.DTOs.Sensors;
using WebApplication1.Services;

namespace WebApplication1.Controllers;

[ApiController]
[Route("api/iot/devices")]
[AllowAnonymous]
public sealed class IrrigationDeviceController : ControllerBase
{
    private readonly ISensorDeviceService _devices;
    private readonly IIrrigationService _irrigation;

    public IrrigationDeviceController(ISensorDeviceService devices, IIrrigationService irrigation)
    {
        _devices = devices;
        _irrigation = irrigation;
    }

    [HttpGet("{deviceCode}/pump-command")]
    public async Task<IActionResult> GetPumpCommand(
        string deviceCode,
        [FromHeader(Name = "X-Device-Key")] string apiKey,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(apiKey)) return Unauthorized();
        var device = await _devices.AuthenticateAsync(deviceCode, apiKey);
        if (device is null) return Unauthorized();
        device = await _irrigation.GetSafePumpCommandAsync(device.Id, cancellationToken);
        if (device is null) return NotFound();
        return Ok(new PumpCommandDto(
            device.Id,
            device.PumpDesiredOn,
            device.PumpEmergencyStopped,
            device.IrrigationMode,
            device.PumpMaxRunSeconds,
            device.PumpCooldownSeconds,
            device.PumpStartedAtUtc,
            device.PumpNextAllowedAtUtc,
            device.PumpLastReason,
            device.PumpStateChangedAtUtc));
    }
}
