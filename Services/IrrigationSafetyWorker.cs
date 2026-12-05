using Microsoft.Extensions.DependencyInjection;

namespace WebApplication1.Services;

public sealed class IrrigationSafetyWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<IrrigationSafetyWorker> _logger;

    public IrrigationSafetyWorker(IServiceScopeFactory scopeFactory, ILogger<IrrigationSafetyWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await using var scope = _scopeFactory.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<IIrrigationService>()
                    .EnforceRuntimeLimitsAsync(stoppingToken);
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                _logger.LogError(ex, "Irrigation runtime safety check failed.");
            }
        }
    }
}
