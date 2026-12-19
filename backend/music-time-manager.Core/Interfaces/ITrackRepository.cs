using music_time_manager.Core.Models;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Core.Interfaces;

/// <remarks>
/// Isolation: every method takes groupId and releaseId (and trackId below a track); rows of another
/// release or group are never read or changed.
/// </remarks>
public interface ITrackRepository
{
    Task<List<TrackSummary>> GetTracks(Guid groupId, Guid releaseId, CancellationToken ct);
    Task<int> CountTracks(Guid groupId, Guid releaseId, CancellationToken ct);
    Task<bool> TrackExists(Guid groupId, Guid releaseId, Guid trackId, CancellationToken ct);
    Task CreateTrack(Guid groupId, Guid releaseId, Guid trackId, string title, Guid createdBy, CancellationToken ct);
    Task<TrackOwner?> GetOwner(Guid trackId, CancellationToken ct);
    Task<bool> RenameTrack(Guid groupId, Guid releaseId, Guid trackId, string title, CancellationToken ct);
    /// <summary>Removes the track with its versions and comments.</summary>
    Task<bool> DeleteTrack(Guid groupId, Guid releaseId, Guid trackId, CancellationToken ct);

    Task AddPendingVersion(Guid trackId, Guid versionId, string objectKey, string fileName, string contentType,
        long sizeBytes, Guid uploadedBy, CancellationToken ct);
    Task<TrackVersionFile?> GetVersion(Guid groupId, Guid releaseId, Guid trackId, Guid versionId, CancellationToken ct);
    /// <summary>Marks a pending version ready and gives it the next number of its track.</summary>
    Task CompleteVersion(Guid versionId, long sizeBytes, double durationSeconds, float[] peaks, CancellationToken ct);
    Task DeleteVersion(Guid versionId, CancellationToken ct);

    Task<List<TrackComment>> GetComments(Guid groupId, Guid releaseId, Guid trackId, CancellationToken ct);
    Task<TrackComment?> GetComment(Guid groupId, Guid releaseId, Guid trackId, Guid commentId, CancellationToken ct);
    Task AddComment(Guid commentId, Guid versionId, Guid? parentId, CommentKind kind, double startSeconds,
        double? endSeconds, string text, Guid authorId, CancellationToken ct);
    Task UpdateComment(Guid commentId, string? text, bool? resolved, CancellationToken ct);
    /// <summary>Replies go with the comment.</summary>
    Task DeleteComment(Guid commentId, CancellationToken ct);
}
