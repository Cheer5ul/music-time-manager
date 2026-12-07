using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using music_time_manager.Application.Interfaces.Services;

namespace music_time_manager.Infrastructure.Storage;

/// <summary>Settings section "Storage" (env: Storage__Endpoint, Storage__Bucket, ...).</summary>
public class StorageOptions
{
    /// <summary>S3 endpoint, e.g. https://s3.us-east-005.backblazeb2.com or http://localhost:9000 for MinIO.</summary>
    public string Endpoint { get; init; } = string.Empty;
    public string Bucket { get; init; } = string.Empty;
    public string KeyId { get; init; } = string.Empty;
    public string ApplicationKey { get; init; } = string.Empty;
    /// <summary>For B2 the middle part of the endpoint (us-east-005); MinIO accepts any.</summary>
    public string Region { get; init; } = "us-east-1";

    public bool IsConfigured =>
        Uri.TryCreate(Endpoint, UriKind.Absolute, out _) && !string.IsNullOrWhiteSpace(Bucket)
                                                         && !string.IsNullOrWhiteSpace(KeyId)
                                                         && !string.IsNullOrWhiteSpace(ApplicationKey);
}

/// <summary>S3-compatible storage: Backblaze B2 in production, MinIO in tests.</summary>
public sealed class S3AudioStorage : IAudioStorage, IDisposable
{
    private readonly StorageOptions _options;
    private readonly AmazonS3Client? _client;
    private readonly Protocol _protocol;

    public S3AudioStorage(IOptions<StorageOptions> options)
    {
        _options = options.Value;
        if (!_options.IsConfigured) return;

        var endpoint = new Uri(_options.Endpoint);
        _protocol = endpoint.Scheme == Uri.UriSchemeHttp ? Protocol.HTTP : Protocol.HTTPS;
        _client = new AmazonS3Client(new BasicAWSCredentials(_options.KeyId, _options.ApplicationKey),
            new AmazonS3Config
            {
                ServiceURL = endpoint.ToString(),
                AuthenticationRegion = _options.Region,
                ForcePathStyle = true,
                // B2 rejects the checksum headers newer SDKs add by default.
                RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
                ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED,
            });
    }

    public bool IsConfigured => _client is not null;

    private AmazonS3Client Client =>
        _client ?? throw new InvalidOperationException("Storage is not configured.");

    public Task<string> GetUploadUrl(string key, string contentType, long sizeBytes, string contentMd5, TimeSpan validFor)
    {
        var request = new GetPreSignedUrlRequest
        {
            BucketName = _options.Bucket,
            Key = key,
            Verb = HttpVerb.PUT,
            ContentType = contentType,
            Protocol = _protocol,
            Expires = DateTime.UtcNow.Add(validFor),
        };
        // Signed Content-Length: a presigned PUT cannot cap the size otherwise, and the URL stays usable until it
        // expires, so without this a member could swap the checked file for a huge one after completing.
        request.Headers.ContentLength = sizeBytes;
        // Signed MD5: storage checks the bytes against it, so not even a same-size file can replace the checked one.
        request.Headers.ContentMD5 = contentMd5;
        return Client.GetPreSignedURLAsync(request);
    }

    public async Task<byte[]> ReadStart(string key, int count, CancellationToken ct)
    {
        using var response = await Client.GetObjectAsync(new GetObjectRequest
        {
            BucketName = _options.Bucket, Key = key, ByteRange = new ByteRange(0, count - 1),
        }, ct);
        var buffer = new byte[count];
        var read = 0;
        while (read < count)
        {
            var n = await response.ResponseStream.ReadAsync(buffer.AsMemory(read), ct);
            if (n == 0) break;
            read += n;
        }
        return buffer[..read];
    }

    public Task<string> GetDownloadUrl(string key, string? saveAsFileName, TimeSpan validFor)
    {
        var request = new GetPreSignedUrlRequest
        {
            BucketName = _options.Bucket,
            Key = key,
            Verb = HttpVerb.GET,
            Protocol = _protocol,
            Expires = DateTime.UtcNow.Add(validFor),
        };
        if (saveAsFileName is not null)
            request.ResponseHeaderOverrides.ContentDisposition = ContentDisposition(saveAsFileName);
        return Client.GetPreSignedURLAsync(request);
    }

    public async Task<StoredObject?> Find(string key, CancellationToken ct)
    {
        try
        {
            var head = await Client.GetObjectMetadataAsync(_options.Bucket, key, ct);
            return new StoredObject(head.ContentLength, head.Headers.ContentType);
        }
        catch (AmazonS3Exception e) when (e.StatusCode == System.Net.HttpStatusCode.NotFound)
        {
            return null;
        }
    }

    public async Task DeletePrefix(string prefix, CancellationToken ct)
    {
        // Every version by id: a plain delete on B2 (and any versioned bucket) only hides the file and keeps
        // paying for it. One by one: the multi-object delete needs a checksum header B2 does not accept.
        var request = new ListVersionsRequest { BucketName = _options.Bucket, Prefix = prefix };
        while (true)
        {
            var page = await Client.ListVersionsAsync(request, ct);
            foreach (var version in page.Versions ?? [])
                await Client.DeleteObjectAsync(new DeleteObjectRequest
                {
                    BucketName = _options.Bucket, Key = version.Key, VersionId = version.VersionId,
                }, ct);
            if (page.IsTruncated != true) break;
            request.KeyMarker = page.NextKeyMarker;
            request.VersionIdMarker = page.NextVersionIdMarker;
        }
    }

    public Task Copy(string fromKey, string toKey, CancellationToken ct) =>
        Client.CopyObjectAsync(new CopyObjectRequest
        {
            SourceBucket = _options.Bucket, SourceKey = fromKey,
            DestinationBucket = _options.Bucket, DestinationKey = toKey,
        }, ct);

    /// <summary>attachment with an ASCII fallback and the real (possibly Cyrillic) name per RFC 5987.</summary>
    private static string ContentDisposition(string fileName)
    {
        var ascii = new string(fileName.Select(c => c is >= ' ' and < (char)127 and not '"' and not '\\' ? c : '_').ToArray());
        return $"attachment; filename=\"{ascii}\"; filename*=UTF-8''{Uri.EscapeDataString(fileName)}";
    }

    public void Dispose() => _client?.Dispose();
}

public static class StorageServiceExtensions
{
    public static IServiceCollection AddAudioStorage(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<StorageOptions>(configuration.GetSection("Storage"));
        services.AddSingleton<IAudioStorage, S3AudioStorage>();
        return services;
    }
}
