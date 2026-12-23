using Microsoft.EntityFrameworkCore;
using System.Diagnostics;
using System.Net;
using System.Security.Claims;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.CookiePolicy;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.AspNetCore.RateLimiting;
using music_time_manager;
using music_time_manager.Application.Services;
using music_time_manager.Infrastructure;
using music_time_manager.Infrastructure.Options;
using music_time_manager.Persistence;
using music_time_manager.API.Authorization;
using music_time_manager.API.Extensions;
using music_time_manager.Persistence.Repositories;
using music_time_manager.API.Middlewares;
using music_time_manager.API.Middlewares.ExceptionHandlers;
using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Infrastructure.Notifications;
using music_time_manager.Infrastructure.Storage;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddProblemDetails(configure =>
{
    configure.CustomizeProblemDetails = context =>
    {
        context.ProblemDetails.Extensions.TryAdd("requestId", context.HttpContext.TraceIdentifier);

        if (context.Exception is not null)
        {
            context.ProblemDetails.Detail = builder.Environment.IsDevelopment()
                ? context.Exception.Message
                : "An unexpected error occurred";
        }
    };
});

builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(nameof(JwtOptions)));

builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    });

builder.Services.AddMemoryCache();
builder.Services.AddScoped<UserAccessCache>();
builder.Services.AddSingleton<RegistrationIpGuard>();
builder.Services.AddScoped<IAuthorizationHandler, ApprovedUserHandler>();

builder.Services.AddAuthorization(options =>
{
    // [Authorize] and endpoints without attributes both require an approved account.
    var approved = new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .AddRequirements(new ApprovedUserRequirement(requireSiteAdmin: false))
        .Build();
    options.DefaultPolicy = approved;
    options.FallbackPolicy = approved;

    options.AddPolicy(Policies.Authenticated, policy => policy.RequireAuthenticatedUser());
    options.AddPolicy(Policies.SiteAdmin, policy => policy
        .RequireAuthenticatedUser()
        .AddRequirements(new ApprovedUserRequirement(requireSiteAdmin: true)));
});

builder.Services.AddHealthChecks();

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

builder.Services.AddApiAuthentication(builder.Configuration);

// Connecting db
builder.Services.AddPersistence(builder.Configuration);

// Services
builder.Services.AddScoped<IUserService, UserService>();
builder.Services.AddScoped<ITaskService, TaskService>();
builder.Services.AddScoped<ISubtaskService, SubtaskService>();
builder.Services.AddScoped<IGroupService, GroupService>();
builder.Services.AddScoped<IReleaseService, ReleaseService>();
builder.Services.AddScoped<ITrackService, TrackService>();
builder.Services.AddScoped<IFeedService, FeedService>();
builder.Services.AddScoped<IBeatService, BeatService>();
builder.Services.AddScoped<ILearningService, LearningService>();
builder.Services.AddScoped<ITaskHandoffService, TaskHandoffService>();
builder.Services.AddAudioStorage(builder.Configuration);

// Handlers
builder.Services.AddScoped<IFailureHandler, FailureHandler>();
builder.Services.AddSingleton<music_time_manager.API.Events.LiveEvents>();

builder.Services.AddScoped<IJwtProvider, JwtProvider>();
builder.Services.AddScoped<IPasswordHasher, PasswordHasher>();

builder.Services.AddScoped<ITelegramLinkService, TelegramLinkService>();
builder.Services.AddScoped<TelegramUpdateHandler>();

builder.Services.AddHostedService<TelegramPollingService>();

builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

builder.Services.AddTelegramService(builder.Configuration);

builder.Services.Configure<EmailOptions>(builder.Configuration.GetSection("Email"));
builder.Services.AddHttpClient<IEmailSender, BrevoEmailSender>(http => http.Timeout = TimeSpan.FromSeconds(10));

// Tests disable limits: many requests come from one client.
var rateLimitingEnabled = builder.Configuration.GetValue("RateLimiting:Enabled", true);

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    options.OnRejected = async (context, token) =>
    {
        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out TimeSpan retryAfter))
        {
            context.HttpContext.Response.Headers.RetryAfter = $"{retryAfter.TotalSeconds}";

            ProblemDetailsFactory problemDetailsFactory = context.HttpContext.RequestServices
                .GetRequiredService<ProblemDetailsFactory>();
            Microsoft.AspNetCore.Mvc.ProblemDetails problemDetails = problemDetailsFactory
                .CreateProblemDetails(
                    context.HttpContext,
                    StatusCodes.Status429TooManyRequests,
                    "Too many requests",
                    detail: $"Too many requests. Please try again after {retryAfter.TotalSeconds} seconds. ");

            await context.HttpContext.Response.WriteAsJsonAsync(problemDetails, cancellationToken: token);
        }
    };

    options.AddPolicy("per-user", httpContext =>
    {
        if (!rateLimitingEnabled) return RateLimitPartition.GetNoLimiter("disabled");

        string? userId = httpContext.User.FindFirstValue("userId");
        if (string.IsNullOrWhiteSpace(userId))
            return RateLimitPartition.GetFixedWindowLimiter(
                $"anon:{httpContext.Connection.RemoteIpAddress}",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 30, Window = TimeSpan.FromMinutes(1) });

        // Reads get their own, larger bucket: one screen fires many GETs (members page loads stats per member),
        // and a shared bucket made normal browsing hit 429.
        bool isRead = HttpMethods.IsGet(httpContext.Request.Method) || HttpMethods.IsHead(httpContext.Request.Method);
        return isRead
            ? RateLimitPartition.GetTokenBucketLimiter($"read:{userId}", _ => new TokenBucketRateLimiterOptions
            {
                TokenLimit = 600,
                TokensPerPeriod = 300,
                ReplenishmentPeriod = TimeSpan.FromMinutes(1)
            })
            : RateLimitPartition.GetTokenBucketLimiter($"write:{userId}", _ => new TokenBucketRateLimiterOptions
            {
                TokenLimit = 120,
                TokensPerPeriod = 60,
                ReplenishmentPeriod = TimeSpan.FromMinutes(1)
            });
    });

    // Invite codes must not be brute-forced: few attempts per user.
    options.AddPolicy("join", httpContext => !rateLimitingEnabled
        ? RateLimitPartition.GetNoLimiter("disabled")
        : RateLimitPartition.GetFixedWindowLimiter(
            httpContext.User.FindFirstValue("userId") ?? "anonymous",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(10)
            }));

    // Emails cost quota (300 a day on the free plan) and land in strangers' inboxes.
    options.AddPolicy("email", httpContext => !rateLimitingEnabled
        ? RateLimitPartition.GetNoLimiter("disabled")
        : RateLimitPartition.GetFixedWindowLimiter(
            RegistrationIpGuard.Key(httpContext.Connection.RemoteIpAddress),
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromHours(1)
            }));

    options.AddPolicy("auth", httpContext => !rateLimitingEnabled
        ? RateLimitPartition.GetNoLimiter("disabled")
        : RateLimitPartition.GetFixedWindowLimiter(
            httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1)
            }));
});



builder.Services.AddCors(options =>
{
    options.AddPolicy("frontend", policy =>
    {
        policy.WithOrigins(
                "http://127.0.0.1:5173",
                "http://localhost:5173",
                "https://music-time-manager-1.onrender.com",
                // Capacitor mobile app WebView origins (Android, iOS).
                "https://localhost",
                "capacitor://localhost")
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

var app = builder.Build();

var forwardedOptions = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
};
forwardedOptions.KnownNetworks.Clear();
forwardedOptions.KnownProxies.Clear();

app.UseForwardedHeaders(forwardedOptions);

// Render sits behind Cloudflare: the last X-Forwarded-For hop is a Cloudflare edge that many users share,
// so rate limits keyed by it would lump strangers together. Cloudflare overwrites CF-Connecting-IP with the
// real client address. No header (local runs) keeps the address found above.
app.Use((context, next) =>
{
    if (IPAddress.TryParse(context.Request.Headers["CF-Connecting-IP"], out var clientIp))
        context.Connection.RemoteIpAddress = clientIp;
    return next();
});

var logger = app.Services.GetRequiredService<ILogger<Program>>();

using (var scope = app.Services.CreateScope())
{
    var serviceProvider = scope.ServiceProvider;
    try
    {
        var dbContext = serviceProvider.GetRequiredService<MusicTimeManagerDbContext>();
        await DbInitializer.InitializeAsync(dbContext);

        // Site admin comes from config, never from the API. Only an existing account is promoted.
        var adminUsername = app.Configuration["Admin:Username"];
        if (!string.IsNullOrWhiteSpace(adminUsername))
        {
            var userRepository = serviceProvider.GetRequiredService<IUserRepository>();
            if (!await userRepository.PromoteToSiteAdmin(adminUsername, CancellationToken.None))
                logger.LogWarning("Admin user {Username} not promoted: no account or several accounts with this name", adminUsername);
        }

        var movedTasks = await LegacyGroupMigration.RunAsync(dbContext, adminUsername);
        if (movedTasks > 0)
            logger.LogInformation("Moved {Count} legacy tasks into group {Group}", movedTasks, LegacyGroupMigration.DefaultGroupName);
        else if (await dbContext.Tasks.AnyAsync(t => t.GroupId == null))
            logger.LogWarning("Tasks without a group stay hidden until Admin:Username points to the site admin");
    }
    catch (Exception ex)
    {
        logger.LogError(ex, ex.Message);
        throw;
    }
}

app.MapHealthChecks("/health").AllowAnonymous();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();

}
app.UseExceptionHandler();
app.UseHttpsRedirection();

app.UseCookiePolicy(new CookiePolicyOptions()
{
    MinimumSameSitePolicy = SameSiteMode.None,
    HttpOnly = HttpOnlyPolicy.Always,
    Secure = CookieSecurePolicy.Always
});
app.UseRouting();

app.UseCors("frontend");

app.UseMiddleware<CsrfHeaderMiddleware>();

app.UseAuthentication();
app.UseAuthorization();

app.UseRateLimiter();

app.MapControllers();


app.Run();

// Exposes Program to WebApplicationFactory in tests.
public partial class Program;
