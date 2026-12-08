
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;
using Npgsql;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Serilog;

using WebApplication1.Authorization;
using WebApplication1.Data;
using WebApplication1.Middleware;
using WebApplication1.Models;
using WebApplication1.Repositories;
using WebApplication1.Services;

AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);

// ========================================
// 1. SERILOG INITIAL CONFIGURATION
// ========================================

Log.Logger = new LoggerConfiguration()
    .WriteTo.Console()
    .CreateBootstrapLogger();

try
{
    var builder = WebApplication.CreateBuilder(args);

    var renderPort = Environment.GetEnvironmentVariable("PORT");
    if (!string.IsNullOrWhiteSpace(renderPort))
    {
        builder.WebHost.UseUrls($"http://0.0.0.0:{renderPort}");
    }

    builder.Services.Configure<ForwardedHeadersOptions>(options =>
    {
        options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        options.KnownIPNetworks.Clear();
        options.KnownProxies.Clear();
    });

    // ========================================
    // 2. SERILOG CONFIGURATION
    // ========================================

    builder.Host.UseSerilog((context, services, configuration) =>
    {
        configuration
            .ReadFrom.Configuration(context.Configuration)
            .ReadFrom.Services(services)
            .Enrich.FromLogContext()
            .WriteTo.Console();
    });

    // ========================================
    // 3. CONTROLLERS
    // ========================================

    builder.Services.AddControllers();
    builder.Services.AddMemoryCache();

    // Frontend origins are configurable for deployment. Vite's local origin
    // is included for development; do not use a wildcard with bearer tokens.
    var frontendOrigins = (builder.Configuration
        .GetSection("Frontend:AllowedOrigins")
        .Get<string[]>() ?? ["http://localhost:5173"]).ToList();
    var renderExternalUrl = Environment.GetEnvironmentVariable("RENDER_EXTERNAL_URL");
    if (!string.IsNullOrWhiteSpace(renderExternalUrl) &&
        !frontendOrigins.Contains(renderExternalUrl, StringComparer.OrdinalIgnoreCase))
    {
        frontendOrigins.Add(renderExternalUrl.TrimEnd('/'));
    }
    builder.Services.AddCors(options => options.AddPolicy("Frontend", policy =>
        policy.WithOrigins(frontendOrigins.ToArray())
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials()));

    // ========================================
    // 4. DATABASE CONFIGURATION
    // ========================================

    var databaseUrl = Environment.GetEnvironmentVariable("DATABASE_URL");
    var connectionString = !string.IsNullOrWhiteSpace(databaseUrl)
        ? databaseUrl
        : builder.Configuration.GetConnectionString("DefaultConnection")
            ?? throw new InvalidOperationException(
                "DATABASE_URL hoặc DefaultConnection chưa được cấu hình!");

    var isPostgres =
        connectionString.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) ||
        connectionString.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase) ||
        connectionString.Contains("Host=", StringComparison.OrdinalIgnoreCase);

    // Cho phép lấy thông tin HTTP Request
    // phục vụ Audit Log
    builder.Services.AddHttpContextAccessor();

    builder.Services.AddDbContext<AppDbContext>(options =>
    {
        if (isPostgres)
        {
            options.UseNpgsql(NormalizePostgresConnectionString(connectionString));
        }
        else
        {
            options.UseSqlServer(connectionString);
        }
    });

    var openAiApiKey = builder.Configuration[$"{PlantAssistantOptions.SectionName}:ApiKey"];
    if (string.IsNullOrWhiteSpace(openAiApiKey))
        openAiApiKey = builder.Configuration["OPENAI_API_KEY"];
    builder.Services.Configure<PlantAssistantOptions>(options =>
    {
        builder.Configuration.GetSection(PlantAssistantOptions.SectionName).Bind(options);
        if (string.IsNullOrWhiteSpace(options.ApiKey))
            options.ApiKey = openAiApiKey;
    });
    builder.Services.AddHttpClient<IPlantAssistantService, PlantAssistantService>(client =>
    {
        client.BaseAddress = new Uri("https://api.openai.com/v1/");
        client.Timeout = TimeSpan.FromSeconds(45);
    });
    builder.Services.AddHttpClient<IWeatherService, WeatherService>(client =>
    {
        client.Timeout = TimeSpan.FromSeconds(12);
        client.DefaultRequestHeaders.UserAgent.ParseAdd("SmartAgriculture/1.0 (+https://smartfarm-app-jchc.onrender.com)");
    });

    builder.Services.Configure<TelegramOptions>(options =>
    {
        builder.Configuration.GetSection(TelegramOptions.SectionName).Bind(options);
        if (string.IsNullOrWhiteSpace(options.BotToken))
            options.BotToken = builder.Configuration["TELEGRAM_BOT_TOKEN"];
        if (string.IsNullOrWhiteSpace(options.ChatId))
            options.ChatId = builder.Configuration["TELEGRAM_CHAT_ID"];
    });
    builder.Services.AddHttpClient<ITelegramNotificationService, TelegramNotificationService>(client =>
    {
        client.Timeout = TimeSpan.FromSeconds(10);
    });

    // ========================================
    // 5. DEPENDENCY INJECTION
    // ========================================

    // USER
    builder.Services.AddScoped<IUserRepository, UserRepository>();
    builder.Services.AddScoped<IUserService, UserService>();

    // FARM
    builder.Services.AddScoped<IFarmRepository, FarmRepository>();
    builder.Services.AddScoped<IFarmService, FarmService>();

    // FIELD
    builder.Services.AddScoped<IFieldRepository, FieldRepository>();
    builder.Services.AddScoped<IFieldService, FieldService>();

    // CROP
    builder.Services.AddScoped<ICropRepository, CropRepository>();
    builder.Services.AddScoped<ICropService, CropService>();

    // PLANTING
    builder.Services.AddScoped<IPlantingRepository, PlantingRepository>();
    builder.Services.AddScoped<IPlantingService, PlantingService>();

    // HARVEST
    builder.Services.AddScoped<IHarvestRepository, HarvestRepository>();
    builder.Services.AddScoped<IHarvestService, HarvestService>();

    // CARE SCHEDULE
    builder.Services.AddScoped<ICareScheduleRepository, CareScheduleRepository>();
    builder.Services.AddScoped<ICareScheduleService, CareScheduleService>();

    // PEST INCIDENT
    builder.Services.AddScoped<IPestIncidentRepository, PestIncidentRepository>();
    builder.Services.AddScoped<IPestIncidentService, PestIncidentService>();

    // DASHBOARD
    builder.Services.AddScoped<IDashboardService, DashboardService>();

    // IOT
    builder.Services.AddScoped<ISensorDeviceService, SensorDeviceService>();
    builder.Services.AddScoped<ISensorTelemetryService, SensorTelemetryService>();
    builder.Services.AddScoped<IIrrigationService, IrrigationService>();
    builder.Services.AddScoped<IAlertService, AlertService>();
    builder.Services.AddScoped<ISensorMaintenanceService, SensorMaintenanceService>();
    builder.Services.AddSingleton<SensorDeviceRateLimiter>();
    builder.Services.AddSingleton<SensorRealtimePublisher>();
    builder.Services.AddHostedService<SensorRealtimePublisher>(
        provider => provider.GetRequiredService<SensorRealtimePublisher>());
    builder.Services.AddHostedService<SensorRetentionWorker>();
    builder.Services.AddHostedService<SensorOfflineAlertWorker>();
    builder.Services.AddHostedService<IrrigationSafetyWorker>();
    builder.Services.AddSignalR();

    // FILE
    builder.Services.AddScoped<IFileRepository, FileRepository>();
    builder.Services.AddScoped<IFileService, FileService>();

    // AUDIT LOG
    builder.Services.AddScoped<IAuditLogRepository, AuditLogRepository>();
    builder.Services.AddScoped<IAuditLogService, AuditLogService>();

    // OWNERSHIP
    builder.Services.AddScoped<IOwnershipService, OwnershipService>();

    // ========================================
    // 6. JWT CONFIGURATION
    // ========================================

    var jwtSettings = builder.Configuration.GetSection("Jwt");

    var secretKey = jwtSettings["Key"]
        ?? throw new InvalidOperationException(
            "Jwt:Key chưa được cấu hình!");

    var issuer = jwtSettings["Issuer"];
    var audience = jwtSettings["Audience"];

    if (string.IsNullOrWhiteSpace(issuer) ||
        string.IsNullOrWhiteSpace(audience))
    {
        throw new InvalidOperationException(
            "Jwt:Issuer hoặc Jwt:Audience chưa được cấu hình!");
    }

    builder.Services
        .AddAuthentication(options =>
        {
            options.DefaultAuthenticateScheme =
                JwtBearerDefaults.AuthenticationScheme;

            options.DefaultChallengeScheme =
                JwtBearerDefaults.AuthenticationScheme;
        })
        .AddJwtBearer(options =>
        {
            options.Events = new JwtBearerEvents
            {
                OnMessageReceived = context =>
                {
                    var accessToken = context.Request.Query["access_token"];
                    var requestPath = context.HttpContext.Request.Path;
                    if (!string.IsNullOrEmpty(accessToken) &&
                        requestPath.StartsWithSegments("/hubs/farms"))
                    {
                        context.Token = accessToken;
                    }

                    return Task.CompletedTask;
                }
            };

            options.TokenValidationParameters =
                new TokenValidationParameters
                {
                    ValidateIssuerSigningKey = true,

                    IssuerSigningKey = new SymmetricSecurityKey(
                        Encoding.UTF8.GetBytes(secretKey)
                    ),

                    ValidateIssuer = true,
                    ValidIssuer = issuer,

                    ValidateAudience = true,
                    ValidAudience = audience,

                    ValidateLifetime = true,

                    RoleClaimType = ClaimTypes.Role,

                    ClockSkew = TimeSpan.Zero
                };
        });

    // ========================================
    // 7. AUTHORIZATION + PERMISSION POLICIES
    // ========================================

    builder.Services.AddAuthorization(options =>
    {
        // ADMIN ONLY
        options.AddPolicy("AdminOnly", policy =>
            policy.RequireRole("Admin"));

        // FARMER OR ADMIN
        options.AddPolicy("FarmerOrAdmin", policy =>
            policy.RequireRole("Farmer", "Admin"));

        // PERMISSION POLICIES
        foreach (var permission in Permissions.All)
        {
            options.AddPolicy(permission, policy =>
                policy.RequireClaim("permission", permission));
        }
    });

    // ========================================
    // 8. SWAGGER CONFIGURATION + JWT
    // ========================================

    builder.Services.AddEndpointsApiExplorer();

    builder.Services.AddSwaggerGen(options =>
    {
        options.SwaggerDoc("v1", new OpenApiInfo
        {
            Title = "Smart Agriculture API",
            Version = "v1",
            Description = "API quản lý nông nghiệp thông minh"
        });

        // JWT BEARER AUTHENTICATION
        options.AddSecurityDefinition("Bearer",
            new OpenApiSecurityScheme
            {
                Name = "Authorization",
                Type = SecuritySchemeType.Http,
                Scheme = "bearer",
                BearerFormat = "JWT",
                In = ParameterLocation.Header,
                Description = "Nhập JWT Token để xác thực API"
            });

        // SWAGGER AUTHORIZE
        options.AddSecurityRequirement(document =>
            new OpenApiSecurityRequirement
            {
                [new OpenApiSecuritySchemeReference(
                    "Bearer",
                    document)] = []
            });
    });

    // ========================================
    // 9. BUILD APPLICATION
    // ========================================

    var app = builder.Build();

    using (var scope = app.Services.CreateScope())
    {
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if (db.Database.IsNpgsql())
        {
            await db.Database.EnsureCreatedAsync();
            Log.Information("PostgreSQL schema ensured.");
        }

        var seedUsername = builder.Configuration["SeedAdmin:Username"]?.Trim();
        var seedPassword = builder.Configuration["SeedAdmin:Password"];
        var seedEmail = builder.Configuration["SeedAdmin:Email"]?.Trim();
        if (!string.IsNullOrWhiteSpace(seedUsername) && !string.IsNullOrWhiteSpace(seedPassword))
        {
            var exists = await db.Users.AnyAsync(u => u.Username == seedUsername);
            if (!exists)
            {
                using var hmac = new HMACSHA512();
                db.Users.Add(new User
                {
                    Username = seedUsername,
                    Email = string.IsNullOrWhiteSpace(seedEmail) ? $"{seedUsername}@smartfarm.local" : seedEmail,
                    FullName = "System Administrator",
                    PasswordHash = hmac.ComputeHash(Encoding.UTF8.GetBytes(seedPassword)),
                    PasswordSalt = hmac.Key,
                    Role = "Admin",
                    CreatedAt = DateTime.UtcNow,
                    IsActive = true
                });
                await db.SaveChangesAsync();
                Log.Information("Seeded initial Admin user: {Username}", seedUsername);
            }
        }
    }

    app.UseForwardedHeaders();

    // ========================================
    // 10. GLOBAL EXCEPTION HANDLING
    // ========================================

    app.UseMiddleware<ExceptionMiddleware>();

    // ========================================
    // 11. SERILOG REQUEST LOGGING
    // ========================================

    app.UseSerilogRequestLogging();

    // ========================================
    // 12. SWAGGER
    // ========================================

    app.UseSwagger();

    app.UseSwaggerUI(options =>
    {
        options.SwaggerEndpoint(
            "/swagger/v1/swagger.json",
            "Smart Agriculture API V1"
        );

        options.DocumentTitle = "Smart Agriculture API";
    });

    // ========================================
    // 13. HTTPS REDIRECTION & STATIC FRONTEND
    // ========================================

    if (string.IsNullOrWhiteSpace(renderPort))
    {
        app.UseHttpsRedirection();
    }

    app.UseDefaultFiles();
    app.UseStaticFiles();

    // ========================================
    // 14. AUTHENTICATION
    // ========================================

    app.UseCors("Frontend");

    app.UseAuthentication();

    // ========================================
    // 15. AUTHORIZATION
    // ========================================

    app.UseAuthorization();

    // ========================================
    // 16. MAP CONTROLLERS
    // ========================================

    app.MapGet("/health", () => Results.Ok(new { status = "ok" }));
    app.MapControllers();
    app.MapHub<WebApplication1.Hubs.FarmHub>("/hubs/farms");

    var webRoot = app.Environment.WebRootPath
        ?? Path.Combine(app.Environment.ContentRootPath, "wwwroot");
    if (File.Exists(Path.Combine(webRoot, "index.html")))
    {
        app.MapFallbackToFile("index.html");
    }

    // ========================================
    // 17. APPLICATION START
    // ========================================

    Log.Information("========================================");
    Log.Information("Smart Agriculture API is starting...");
    Log.Information("Environment: {Environment}",
        app.Environment.EnvironmentName);
    Log.Information("========================================");

    app.Run();
}
catch (Exception ex)
{
    Log.Fatal(ex, "Smart Agriculture API stopped unexpectedly.");
}
finally
{
    Log.CloseAndFlush();
}

static string NormalizePostgresConnectionString(string raw)
{
    if (!raw.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) &&
        !raw.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
    {
        return raw;
    }

    var uri = new Uri(raw);
    var userInfo = uri.UserInfo.Split(':', 2);
    var csb = new NpgsqlConnectionStringBuilder
    {
        Host = uri.Host,
        Port = uri.Port > 0 ? uri.Port : 5432,
        Database = uri.AbsolutePath.TrimStart('/'),
        Username = userInfo.Length > 0 ? Uri.UnescapeDataString(userInfo[0]) : string.Empty,
        Password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : string.Empty,
        SslMode = SslMode.Prefer
    };

    return csb.ConnectionString;
}
