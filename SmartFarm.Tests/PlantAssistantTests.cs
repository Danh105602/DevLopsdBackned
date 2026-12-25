using System.Net;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using WebApplication1.Data;
using WebApplication1.DTOs.Weather;
using WebApplication1.Services;
using Xunit;

namespace SmartFarm.Tests;

public sealed class PlantAssistantTests
{
    private sealed class StubWeather : IWeatherService
    {
        public Task<List<LocationSuggestionDto>> SearchLocationsAsync(string query, CancellationToken ct) => Task.FromResult(new List<LocationSuggestionDto>());
        public Task<ReverseLocationDto?> ReverseGeocodeAsync(double lat, double lon, CancellationToken ct) => Task.FromResult<ReverseLocationDto?>(null);
        public Task<string?> ValidateFarmLocationAsync(string query, CancellationToken ct) => Task.FromResult<string?>(null);
        public Task<WeatherResponseDto?> GetFarmWeatherAsync(int farmId, string farmName, string location, double lat, double lon, CancellationToken ct) =>
            Task.FromResult<WeatherResponseDto?>(null);
    }

    private sealed class StubHttpHandler(Func<HttpRequestMessage, HttpResponseMessage> handler) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(handler(request));
    }

    private static PestRiskForecastService CreateKnowledge()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"smartfarm-pa-{Guid.NewGuid():N}")
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        var db = new AppDbContext(options, new HttpContextAccessor());
        return new PestRiskForecastService(db, new StubWeather());
    }

    [Fact]
    public async Task BuiltInIpmFallback_AnswersAccuratelyWithoutExternalApiKeys()
    {
        var http = new HttpClient(new StubHttpHandler(_ => new HttpResponseMessage(HttpStatusCode.InternalServerError)));
        var service = new PlantAssistantService(
            http,
            Options.Create(new PlantAssistantOptions()),
            CreateKnowledge(),
            NullLogger<PlantAssistantService>.Instance);

        Assert.True(service.IsConfigured);
        Assert.False(service.HasExternalAi);
        Assert.Equal("SmartFarm IPM (Nội bộ)", service.ActiveProvider);

        var farmContext = """
        {
          "weather": { "status": "available", "current": { "temperatureC": 27.5, "humidityPercent": 88, "rainProbabilityPercent": 75 } },
          "sensors": { "latestReadings": [{ "temperatureC": 26.8, "soilMoisturePercent": 74, "ph": 6.2 }] },
          "pestHistory": [{ "pestName": "Đạo ôn lá" }]
        }
        """;

        var reply = await service.ReplyAsync("la lua bi dom hinh thoi dao on", [], "Lúa ST25", farmContext, null, CancellationToken.None);

        Assert.True(reply.UsedBuiltInFallback);
        Assert.Contains("Đạo ôn", reply.Text);
        Assert.Contains("PHI", reply.Text);
        Assert.Contains("75%", reply.Text);
    }

    [Fact]
    public async Task MultiProvider_FailsOverFromGemini429_ToGroqSuccess()
    {
        var calledUrls = new List<string>();
        var http = new HttpClient(new StubHttpHandler(req =>
        {
            var url = req.RequestUri!.ToString();
            calledUrls.Add(url);
            if (url.Contains("generativelanguage.googleapis.com"))
                return new HttpResponseMessage(HttpStatusCode.TooManyRequests);
            if (url.Contains("api.groq.com"))
            {
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent("""{"choices":[{"message":{"content":"Kiểm tra mặt dưới lá non để phòng bọ trĩ."}}]}""")
                };
            }
            return new HttpResponseMessage(HttpStatusCode.BadGateway);
        }));

        var service = new PlantAssistantService(
            http,
            Options.Create(new PlantAssistantOptions
            {
                GeminiApiKey = "fake-gemini-key",
                GroqApiKey = "fake-groq-key"
            }),
            CreateKnowledge(),
            NullLogger<PlantAssistantService>.Instance);

        Assert.True(service.HasExternalAi);
        Assert.Equal("Google Gemini", service.ActiveProvider);
        Assert.Equal(["Google Gemini", "Groq"], service.ConfiguredProviders);

        var reply = await service.ReplyAsync("Ớt bị xoăn lá non", [], "Ớt", null, null, CancellationToken.None);

        Assert.False(reply.UsedBuiltInFallback);
        Assert.StartsWith("Groq AI", reply.Provider);
        Assert.Contains("bọ trĩ", reply.Text);
        Assert.Contains(calledUrls, u => u.Contains("generativelanguage.googleapis.com"));
        Assert.Contains(calledUrls, u => u.Contains("api.groq.com"));
    }

    [Fact]
    public async Task VertexExpressKey_RoutesToAiPlatformEndpointWithHeader()
    {
        string? seenUrl = null;
        string? seenHeader = null;
        var http = new HttpClient(new StubHttpHandler(req =>
        {
            seenUrl = req.RequestUri!.ToString();
            seenHeader = req.Headers.TryGetValues("x-goog-api-key", out var vals) ? vals.FirstOrDefault() : null;
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent("""{"candidates":[{"content":{"parts":[{"text":"Đốm hình thoi là dấu hiệu đặc trưng của bệnh đạo ôn lá."}]}}]}""")
            };
        }));

        var service = new PlantAssistantService(
            http,
            Options.Create(new PlantAssistantOptions { GeminiApiKey = "AQ.test-vertex-express-key" }),
            CreateKnowledge(),
            NullLogger<PlantAssistantService>.Instance);

        var reply = await service.ReplyAsync("Lá lúa đốm hình thoi", [], "Lúa", null, null, CancellationToken.None);

        Assert.False(reply.UsedBuiltInFallback);
        Assert.Contains("aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent", seenUrl);
        Assert.Equal("AQ.test-vertex-express-key", seenHeader);
        Assert.Contains("đạo ôn", reply.Text, StringComparison.OrdinalIgnoreCase);
    }
}
