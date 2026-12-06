using music_time_manager.Core.Errors;

namespace music_time_manager.Core.Models;

public enum MediaKind
{
    Image,
    Video,
    Audio,
}

/// <summary>An attachment as stored: the service turns the key into a short-lived URL.</summary>
/// <param name="Width">Images and videos: lets the page reserve the space before loading. 0 for audio.</param>
/// <param name="Peaks">Audio only: a small waveform computed in the browser, so the player never decodes.</param>
public record FeedMediaFile(Guid Id, MediaKind Kind, string ObjectKey, string ContentType, long SizeBytes,
    int Width, int Height, double DurationSeconds, float[]? Peaks, string? FileName);

/// <summary>A published post as the repository reads it.</summary>
public record FeedPostRow(Guid Id, Guid AuthorId, string AuthorName, long? AuthorAvatarVersion, string Text,
    DateTime PublishedAt, IReadOnlyList<FeedMediaFile> Media, int Likes, bool LikedByMe, int Comments);

public record FeedMedia(Guid Id, MediaKind Kind, string Url, int Width, int Height, double DurationSeconds,
    float[]? Peaks, string? FileName);

public record FeedPost(Guid Id, Guid AuthorId, string AuthorName, long? AuthorAvatarVersion, string Text,
    DateTime PublishedAt, IReadOnlyList<FeedMedia> Media, int Likes, bool LikedByMe, int Comments);

/// <summary>NextBefore: pass it as ?before= for the next page; null when this page is the last.</summary>
public record FeedPage(IReadOnlyList<FeedPost> Posts, DateTime? NextBefore);

public record FeedComment(Guid Id, Guid AuthorId, string AuthorName, long? AuthorAvatarVersion, string Text,
    DateTime CreatedAt);

/// <summary>What the browser declares for each attachment before it uploads it.</summary>
public record FeedMediaUpload(MediaKind Kind, string ContentType, long SizeBytes, string ContentMd5, int Width,
    int Height, double DurationSeconds, float[]? Peaks, string? FileName);

public record FeedMediaTicket(Guid MediaId, string UploadUrl, string ContentType);

/// <summary>Uploads is empty for a text-only post: it is published at once.</summary>
public record CreatedPost(Guid Id, IReadOnlyList<FeedMediaTicket> Uploads);

public static class FeedRules
{
    public const int MAX_TEXT_LENGTH = 2000;
    public const int MAX_COMMENT_LENGTH = 1000;
    public const int MAX_MEDIA = 4;
    public const int PAGE_SIZE = 20;
    /// <summary>Enough bars for the compact feed player; a long track would bloat every feed page otherwise.</summary>
    public const int MAX_PEAKS = 300;
    public const int MAX_SIDE = 8192;
    public const int MAX_FILE_NAME = 200;
    public const int MAX_DRAFTS = 3;

    private record KindRule(long MaxBytes, double MaxSeconds, Dictionary<string, string> Extensions);

    private static readonly Dictionary<MediaKind, KindRule> Rules = new()
    {
        // The browser shrinks photos to ~1600 px WebP (a few hundred KB); the limit only stops abuse.
        [MediaKind.Image] = new(5L * 1024 * 1024, 0, new(StringComparer.OrdinalIgnoreCase)
        {
            ["image/webp"] = ".webp", ["image/jpeg"] = ".jpg", ["image/png"] = ".png",
        }),
        // Videos go up as recorded: a phone minute of 1080p is ~100 MB.
        [MediaKind.Video] = new(200L * 1024 * 1024, 10 * 60, new(StringComparer.OrdinalIgnoreCase)
        {
            ["video/mp4"] = ".mp4", ["video/webm"] = ".webm", ["video/quicktime"] = ".mov",
        }),
        // The browser compresses to 256 kbps MP3 (~10 MB per 5 minutes) unless the file already is MP3/M4A.
        [MediaKind.Audio] = new(60L * 1024 * 1024, 60 * 60, new(StringComparer.OrdinalIgnoreCase)
        {
            ["audio/mpeg"] = ".mp3", ["audio/mp4"] = ".m4a", ["audio/x-m4a"] = ".m4a", ["audio/aac"] = ".aac",
        }),
    };

    public static long MaxBytes(MediaKind kind) => Rules[kind].MaxBytes;

    public static string? ExtensionFor(MediaKind kind, string? contentType) =>
        contentType is not null && Rules.TryGetValue(kind, out var rule)
                                && rule.Extensions.TryGetValue(contentType, out var ext)
            ? ext
            : null;

    public static Error? CheckPost(string? text, IReadOnlyList<FeedMediaUpload>? media)
    {
        var trimmed = text?.Trim() ?? "";
        media ??= [];
        if (trimmed.Length > MAX_TEXT_LENGTH || trimmed.Length == 0 && media.Count == 0)
            return FeedErrors.InvalidText(MAX_TEXT_LENGTH);
        if (media.Count > MAX_MEDIA || media.Any(m => !IsValid(m))) return FeedErrors.InvalidMedia(MAX_MEDIA);
        return null;
    }

    private static bool IsValid(FeedMediaUpload m)
    {
        if (!Enum.IsDefined(m.Kind) || ExtensionFor(m.Kind, m.ContentType) is null) return false;
        var rule = Rules[m.Kind];
        if (m.SizeBytes <= 0 || m.SizeBytes > rule.MaxBytes || !TrackRules.IsMd5(m.ContentMd5)) return false;
        if (m.FileName is { } name && (name.Length > MAX_FILE_NAME || string.IsNullOrWhiteSpace(name))) return false;
        var sized = m.Width is > 0 and <= MAX_SIDE && m.Height is > 0 and <= MAX_SIDE;
        var timed = m.DurationSeconds > 0 && m.DurationSeconds <= rule.MaxSeconds;
        return m.Kind switch
        {
            MediaKind.Image => sized && m.Peaks is null,
            MediaKind.Video => sized && timed && m.Peaks is null,
            MediaKind.Audio => timed && m.FileName is not null && m.Peaks is { Length: > 0 and <= MAX_PEAKS }
                               && m.Peaks.All(p => p is >= 0 and <= 1),
            _ => false,
        };
    }

    public static Error? CheckComment(string? text) =>
        string.IsNullOrWhiteSpace(text) || text.Trim().Length > MAX_COMMENT_LENGTH
            ? FeedErrors.InvalidComment(MAX_COMMENT_LENGTH)
            : null;

    /// <summary>The file starts like what it claims to be: the declared type is only a claim.</summary>
    public static bool LooksLike(MediaKind kind, byte[] head)
    {
        bool At(int offset, string text) =>
            head.Length >= offset + text.Length
            && head.AsSpan(offset, text.Length).SequenceEqual(System.Text.Encoding.ASCII.GetBytes(text));
        return kind switch
        {
            MediaKind.Image => head is [0xFF, 0xD8, 0xFF, ..] || head is [0x89, (byte)'P', (byte)'N', (byte)'G', ..]
                               || At(0, "RIFF") && At(8, "WEBP"),
            // MP4 and MOV share the ISO box layout; WebM starts with the EBML header.
            MediaKind.Video => At(4, "ftyp") || At(4, "moov") || At(4, "wide") || At(4, "mdat")
                               || head is [0x1A, 0x45, 0xDF, 0xA3, ..],
            MediaKind.Audio => TrackRules.LooksLikeAudio(head),
            _ => false,
        };
    }
}
