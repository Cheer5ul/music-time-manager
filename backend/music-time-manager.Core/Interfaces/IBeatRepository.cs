using music_time_manager.Core.Models;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Core.Interfaces;

/// <remarks>Isolation: every lookup takes groupId; beats of another project are never read or changed.</remarks>
public interface IBeatRepository
{
    /// <summary>Finished uploads only, newest first.</summary>
    Task<List<Beat>> GetBeats(Guid groupId, CancellationToken ct);
    /// <summary>Pending uploads count too: each one reserves a place.</summary>
    Task<int> CountBeats(Guid groupId, CancellationToken ct);
    Task<BeatFile?> GetFile(Guid groupId, Guid beatId, CancellationToken ct);
    Task AddPending(Guid groupId, Guid beatId, BeatUpload upload, string objectKey, Guid uploadedBy,
        CancellationToken ct);
    Task Complete(Guid beatId, long sizeBytes, double durationSeconds, float[] peaks, CancellationToken ct);
    /// <summary>Pending uploads of the project created before the given time: abandoned tabs.</summary>
    Task<List<Guid>> GetStalePending(Guid groupId, DateTime createdBefore, CancellationToken ct);
    Task<bool> Update(Guid groupId, Guid beatId, string title, int? bpm, string? key, string? comment, bool rework,
        CancellationToken ct);
    /// <summary>Claims a finished beat nobody holds; false when it is gone or already taken.</summary>
    Task<bool> Take(Guid groupId, Guid beatId, Guid userId, CancellationToken ct);
    Task Free(Guid beatId, CancellationToken ct);
    /// <summary>The discussion goes with the beat.</summary>
    Task<bool> Delete(Guid groupId, Guid beatId, CancellationToken ct);
    /// <summary>Oldest first; empty when the beat is not a finished one of this project.</summary>
    Task<List<BeatComment>> GetComments(Guid groupId, Guid beatId, CancellationToken ct);
    Task<BeatComment?> GetComment(Guid groupId, Guid beatId, Guid commentId, CancellationToken ct);
    Task AddComment(Guid commentId, Guid beatId, Guid authorId, string text, CancellationToken ct);
    Task DeleteComment(Guid commentId, CancellationToken ct);
}
