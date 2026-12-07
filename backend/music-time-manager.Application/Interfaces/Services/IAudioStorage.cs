namespace music_time_manager.Application.Interfaces.Services;

public record StoredObject(long SizeBytes, string? ContentType);

/// <summary>
/// Object storage for audio files (Backblaze B2 in production, MinIO in tests). The browser talks to it directly
/// through short-lived signed URLs; the API only signs, checks and deletes.
/// </summary>
public interface IAudioStorage
{
    /// <summary>False when Storage settings are missing: track uploads and playback answer 503.</summary>
    bool IsConfigured { get; }
    /// <summary>
    /// A URL the browser PUTs the file to. The key (so the name and extension), Content-Type, size and Content-MD5
    /// are all signed: storage refuses any other file, also one sent later through the same URL.
    /// </summary>
    Task<string> GetUploadUrl(string key, string contentType, long sizeBytes, string contentMd5, TimeSpan validFor);
    /// <summary>The first bytes of the object (fewer if it is shorter), to check what the file really is.</summary>
    Task<byte[]> ReadStart(string key, int count, CancellationToken ct);
    /// <summary>A URL to read the file; with a file name the browser saves it instead of playing.</summary>
    Task<string> GetDownloadUrl(string key, string? saveAsFileName, TimeSpan validFor);
    /// <summary>Null when there is no such object.</summary>
    Task<StoredObject?> Find(string key, CancellationToken ct);
    Task DeletePrefix(string prefix, CancellationToken ct);
    /// <summary>A server-side copy (type kept): the bytes never pass through the API.</summary>
    Task Copy(string fromKey, string toKey, CancellationToken ct);
}

public static class AudioStorageExtensions
{
    /// <summary>
    /// Removes files after their rows are gone. Best effort: a storage hiccup must not fail the delete
    /// the user asked for, and an orphaned file only costs space.
    /// </summary>
    public static async Task TryDeletePrefix(this IAudioStorage storage, string prefix)
    {
        if (!storage.IsConfigured) return;
        try
        {
            // Not the request's token: the rows are already deleted, the files should follow even if the client left.
            await storage.DeletePrefix(prefix, CancellationToken.None);
        }
        catch (Exception)
        {
            // shortcut: orphaned files are not retried; add a periodic sweep if storage use grows.
        }
    }
}

/// <summary>Where files live in the bucket: one prefix per project, release, track, so deletes are prefix deletes.</summary>
public static class StorageKeys
{
    public static string Group(Guid groupId) => $"groups/{groupId}/";
    public static string Release(Guid groupId, Guid releaseId) => $"{Group(groupId)}releases/{releaseId}/";
    public static string Track(Guid groupId, Guid releaseId, Guid trackId) =>
        $"{Release(groupId, releaseId)}tracks/{trackId}/";
    public static string Version(Guid groupId, Guid releaseId, Guid trackId, Guid versionId, string fileName) =>
        $"{Track(groupId, releaseId, trackId)}{versionId}{Path.GetExtension(fileName).ToLowerInvariant()}";
    public static string Beats(Guid groupId) => $"{Group(groupId)}beats/";
    public static string Beat(Guid groupId, Guid beatId, string fileName) =>
        $"{Beats(groupId)}{beatId}{Path.GetExtension(fileName).ToLowerInvariant()}";
    /// <summary>Feed attachments sit outside projects: the feed is site-wide.</summary>
    public static string Post(Guid postId) => $"feed/{postId}/";
    public static string Media(Guid postId, Guid mediaId, string extension) => $"{Post(postId)}{mediaId}{extension}";
}
