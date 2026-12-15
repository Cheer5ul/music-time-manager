using music_time_manager.Core.Errors;

namespace music_time_manager.Core.Models;

/// <summary>
/// The site-wide "Learning" catalog: sections ("Mixing", "Beatmaking") hold numbered steps
/// ("1. Noise cleanup", "2. EQ"), and each step holds video lessons. Everyone reads it; the site admin
/// and the users the admin allows edit it.
/// </summary>
public record LearningCatalog(bool CanEdit, IReadOnlyList<LearningSection> Sections);

/// <summary>AvatarVersion: the section picture's version for cache-busting URLs; null when it has none.</summary>
public record LearningSection(Guid Id, string Title, long? AvatarVersion, IReadOnlyList<LearningStep> Steps);

public record LearningStep(Guid Id, string Title, string? Description, IReadOnlyList<LearningVideo> Videos);

/// <summary>A video stays on YouTube / Rutube / VK; BackupUrl is a mirror for people who cannot open the main one.</summary>
public record LearningVideo(Guid Id, string Title, string Url, string? BackupUrl);

public static class LearningRules
{
    public const int MAX_TITLE_LENGTH = 100;
    public const int MAX_DESCRIPTION_LENGTH = 1000;
    public const int MAX_URL_LENGTH = 500;
    public const int MAX_SECTIONS = 50;
    public const int MAX_STEPS = 50;
    public const int MAX_VIDEOS = 30;

    /// <summary>Hosts the page knows how to embed. Anything else is refused: the page would only show a bare link.</summary>
    private static readonly string[] VideoHosts =
        ["youtube.com", "youtu.be", "rutube.ru", "vk.com", "vkvideo.ru"];

    public static Error? CheckTitle(string? title) =>
        string.IsNullOrWhiteSpace(title) || title.Trim().Length > MAX_TITLE_LENGTH
            ? LearningErrors.InvalidTitle(title ?? "")
            : null;

    public static Error? CheckDescription(string? description) =>
        description is not null && description.Trim().Length > MAX_DESCRIPTION_LENGTH
            ? LearningErrors.InvalidDescription()
            : null;

    public static Error? CheckUrl(string? url) =>
        IsVideoUrl(url) ? null : LearningErrors.InvalidUrl(url ?? "");

    /// <summary>Empty means "no mirror".</summary>
    public static Error? CheckBackupUrl(string? url) =>
        string.IsNullOrWhiteSpace(url) ? null : CheckUrl(url);

    private static bool IsVideoUrl(string? url)
    {
        if (string.IsNullOrWhiteSpace(url) || url.Trim().Length > MAX_URL_LENGTH) return false;
        if (!Uri.TryCreate(url.Trim(), UriKind.Absolute, out var uri)) return false;
        if (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp) return false;
        var host = uri.Host.ToLowerInvariant();
        return VideoHosts.Any(h => host == h || host.EndsWith("." + h));
    }

    /// <summary>Trimmed text, or null for blank optional fields.</summary>
    public static string? Clean(string? text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();
}
