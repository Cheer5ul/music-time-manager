using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Infrastructure.Notifications;
using music_time_manager.Persistence.Repositories;
using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;
using Testcontainers.PostgreSql;

namespace music_time_manager.Tests.Infrastructure;

/// <summary>
/// Runs the real API against throwaway PostgreSQL and MinIO (S3 storage) containers.
/// One container per test run; tests isolate themselves with unique usernames.
/// </summary>
public sealed class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer _db = new PostgreSqlBuilder("postgres:17-alpine").Build();

    public FakeEmailSender Emails { get; } = new();

    public const string StorageBucket = "trackflow-test";
    private const string StorageUser = "minio-test", StorageSecret = "minio-test-secret";
    private readonly IContainer _storage = new ContainerBuilder()
        // MinIO no longer publishes images on Docker Hub; Bitnami's frozen copy is enough for a throwaway S3.
        .WithImage("bitnamilegacy/minio:latest")
        .WithEnvironment("MINIO_ROOT_USER", StorageUser)
        .WithEnvironment("MINIO_ROOT_PASSWORD", StorageSecret)
        .WithPortBinding(9000, true)
        .WithWaitStrategy(Wait.ForUnixContainer()
            .UntilHttpRequestIsSucceeded(r => r.ForPort(9000).ForPath("/minio/health/live")))
        .Build();

    private string StorageEndpoint => $"http://{_storage.Hostname}:{_storage.GetMappedPublicPort(9000)}";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        // "Testing" environment: user secrets (Development only) are not loaded.
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:MusicTimeManagerDbContext", _db.GetConnectionString());
        builder.UseSetting("JwtOptions:SecretKey", "test-only-secret-key-that-is-long-enough-for-hs256");
        builder.UseSetting("JwtOptions:ExpiresHours", "1");
        builder.UseSetting("TelegramOptions:BotToken", "123456:test-token");
        builder.UseSetting("TelegramOptions:BotUsername", "test_bot");
        builder.UseSetting("RateLimiting:Enabled", "false");
        builder.UseSetting("Storage:Endpoint", StorageEndpoint);
        builder.UseSetting("Storage:Bucket", StorageBucket);
        builder.UseSetting("Storage:KeyId", StorageUser);
        builder.UseSetting("Storage:ApplicationKey", StorageSecret);

        builder.ConfigureTestServices(services =>
        {
            services.Remove(services.Single(sd => sd.ImplementationType == typeof(TelegramPollingService)));
            services.RemoveAll<ITelegramNotificationSender>();
            services.AddSingleton<ITelegramNotificationSender, FakeTelegramNotificationSender>();
            services.RemoveAll<IEmailSender>();
            services.AddSingleton<IEmailSender>(Emails);
        });
    }

    /// <summary>HTTPS base address: the auth cookie is Secure and is not sent over plain HTTP.</summary>
    public HttpClient CreateApiClient()
    {
        var client = CreateClient(new WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost"),
            HandleCookies = true,
        });
        // Same CSRF header the frontend sends on every request.
        client.DefaultRequestHeaders.Add("X-Requested-With", "XMLHttpRequest");
        return client;
    }

    private HttpClient? _adminClient;

    /// <summary>
    /// Client signed in as a site admin. Promoted through the repository,
    /// the same way Program promotes the configured Admin:Username at startup.
    /// </summary>
    public async Task<HttpClient> GetAdminClient()
    {
        if (_adminClient is not null) return _adminClient;

        var client = CreateApiClient();
        var username = await client.RegisterAndLogin(ApiClientExtensions.UniqueUsername("admin"));
        using (var scope = Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<IUserRepository>();
            Assert.True(await users.PromoteToSiteAdmin(username, CancellationToken.None));
        }
        return _adminClient = client;
    }

    /// <summary>Registers a user, has the admin approve them, returns their signed-in client.</summary>
    public async Task<HttpClient> CreateApprovedClient()
    {
        var client = CreateApiClient();
        await client.RegisterAndLogin();
        var me = await client.GetMe();

        var approve = await (await GetAdminClient()).PostAsync($"/admin/users/{me.Id}/approve", null);
        Assert.Equal(System.Net.HttpStatusCode.OK, approve.StatusCode);
        return client;
    }

    private AmazonS3Client StorageClient() => new(new BasicAWSCredentials(StorageUser, StorageSecret),
        new AmazonS3Config { ServiceURL = StorageEndpoint, ForcePathStyle = true, AuthenticationRegion = "us-east-1" });

    /// <summary>Stored versions and delete markers under a key prefix: what the bucket still holds (and bills).</summary>
    public async Task<int> StoredVersionCount(string prefix)
    {
        using var s3 = StorageClient();
        var page = await s3.ListVersionsAsync(new ListVersionsRequest { BucketName = StorageBucket, Prefix = prefix });
        return page.Versions?.Count ?? 0;
    }

    public async Task InitializeAsync()
    {
        await Task.WhenAll(_db.StartAsync(), _storage.StartAsync());
        using var s3 = StorageClient();
        await s3.PutBucketAsync(StorageBucket);
        // Versioned like B2, where a plain delete only hides the file.
        await s3.PutBucketVersioningAsync(new PutBucketVersioningRequest
        {
            BucketName = StorageBucket,
            VersioningConfig = new S3BucketVersioningConfig { Status = VersionStatus.Enabled },
        });
    }

    public new async Task DisposeAsync()
    {
        await base.DisposeAsync();
        await _db.DisposeAsync();
        await _storage.DisposeAsync();
    }
}

[CollectionDefinition(Name)]
public sealed class ApiCollection : ICollectionFixture<ApiFactory>
{
    public const string Name = "api";
}
