using music_time_manager.Core.Errors;

namespace music_time_manager.Core.Models;

/// <summary>
/// A finished beat upload of a project. TakenBy set: someone in the project has claimed it for a track.
/// Rework: someone else's beat, uploaded to be remade; otherwise the uploader's own beat, free to use.
/// </summary>
public record Beat(Guid Id, string Title, int? Bpm, string? Key, string? Comment, bool Rework, string FileName, long SizeBytes,
    double DurationSeconds, Guid UploadedBy, string UploadedByName, DateTime UploadedAt, Guid? TakenBy,
    string? TakenByName, DateTime? TakenAt, int Comments);

/// <summary>A message in a beat's discussion ("hard beat!"), not to be confused with the beat's own Comment note.</summary>
public record BeatComment(Guid Id, Guid AuthorId, string AuthorName, long? AuthorAvatarVersion, string Text,
    DateTime CreatedAt);

/// <summary>A beat row as the services need it, pending or not.</summary>
public record BeatFile(Guid Id, string Title, string ObjectKey, string FileName, string ContentType, long SizeBytes,
    bool Ready, double DurationSeconds, float[]? Peaks, Guid UploadedBy, Guid? TakenBy);

/// <summary>What the browser declares when it adds a beat: its details and the file it is about to upload.</summary>
public record BeatUpload(string Title, int? Bpm, string? Key, string FileName, string ContentType, long SizeBytes,
    string ContentMd5, string? Comment = null, bool Rework = false);

public record BeatTicket(Guid BeatId, string UploadUrl, string ContentType);

public static class BeatRules
{
    public const int MAX_BEATS = 500;
    public const int MIN_BPM = 40;
    public const int MAX_BPM = 300;
    public const int MAX_COMMENT_LENGTH = 500;
    public const int MAX_DISCUSSION_LENGTH = 1000;

    /// <summary>One spelling per key (sharps), so filtering by key finds every beat in it.</summary>
    public static readonly IReadOnlyList<string> Keys =
        new[] { "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B" }
            .SelectMany(n => new[] { n, n + "m" }).ToArray();

    public static Error? CheckDetails(string? title, int? bpm, string? key, string? comment) =>
        TrackRules.CheckTitle(title) is not null ? BeatErrors.InvalidTitle(TrackRules.MAX_TITLE_LENGTH)
        : bpm is < MIN_BPM or > MAX_BPM ? BeatErrors.InvalidBpm(MIN_BPM, MAX_BPM)
        : key is not null && !Keys.Contains(key) ? BeatErrors.InvalidKey()
        : comment?.Length > MAX_COMMENT_LENGTH ? BeatErrors.InvalidComment(MAX_COMMENT_LENGTH)
        : null;

    /// <summary>Blank means none: both the key and the comment are optional.</summary>
    public static string? Optional(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    /// <summary>
    /// Only what the feed plays (MP3, M4A, AAC within its size), so any beat can be shared there as it is.
    /// The browser compresses WAV, FLAC and the like to MP3 before it uploads.
    /// </summary>
    public static Error? CheckFile(string? fileName, string? contentType, long sizeBytes) =>
        string.IsNullOrWhiteSpace(fileName) || fileName.Length > FeedRules.MAX_FILE_NAME
        || FeedRules.ExtensionFor(MediaKind.Audio, contentType) is null
        || sizeBytes <= 0 || sizeBytes > FeedRules.MaxBytes(MediaKind.Audio)
            ? BeatErrors.InvalidFile(FeedRules.MaxBytes(MediaKind.Audio) / 1024 / 1024)
            : null;

    /// <summary>The feed player draws fewer bars: the loudest of each slice, as a level 0..1.</summary>
    public static float[] FeedPeaks(float[] peaks)
    {
        var count = Math.Min(peaks.Length, FeedRules.MAX_PEAKS);
        var result = new float[count];
        for (var i = 0; i < count; i++)
        {
            int from = i * peaks.Length / count, to = (i + 1) * peaks.Length / count;
            for (var j = from; j < to; j++) result[i] = Math.Max(result[i], Math.Min(Math.Abs(peaks[j]), 1));
        }
        return result;
    }
}
