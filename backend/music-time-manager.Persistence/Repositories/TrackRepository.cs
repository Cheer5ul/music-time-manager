using Microsoft.EntityFrameworkCore;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Persistence.Entities;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Persistence.Repositories;

public class TrackRepository(MusicTimeManagerDbContext db) : ITrackRepository
{
    private IQueryable<TrackEntity> TracksOf(Guid groupId, Guid releaseId) =>
        db.Tracks.Where(t => t.GroupId == groupId && t.ReleaseId == releaseId);

    public Task<List<TrackSummary>> GetTracks(Guid groupId, Guid releaseId, CancellationToken ct) =>
        TracksOf(groupId, releaseId).AsNoTracking()
            .OrderBy(t => t.Position).ThenBy(t => t.CreatedAt)
            .Select(t => new TrackSummary(
                t.Id, t.Title, t.Position,
                t.Versions.Where(v => v.Number != null)
                    .OrderByDescending(v => v.Number)
                    .Select(v => new TrackVersion(v.Id, v.Number!.Value, v.FileName, v.SizeBytes, v.DurationSeconds,
                        v.UploadedBy,
                        db.Users.Where(u => u.Id == v.UploadedBy).Select(u => u.UserName).FirstOrDefault() ?? "",
                        v.CompletedAt ?? v.CreatedAt))
                    .ToList(),
                t.Versions.SelectMany(v => v.Comments)
                    .Count(c => c.ParentId == null && c.Kind == CommentKind.Note && !c.Resolved)))
            .ToListAsync(ct);

    public Task<int> CountTracks(Guid groupId, Guid releaseId, CancellationToken ct) =>
        TracksOf(groupId, releaseId).CountAsync(ct);

    public Task<bool> TrackExists(Guid groupId, Guid releaseId, Guid trackId, CancellationToken ct) =>
        TracksOf(groupId, releaseId).AnyAsync(t => t.Id == trackId, ct);

    public async Task CreateTrack(Guid groupId, Guid releaseId, Guid trackId, string title, Guid createdBy,
        CancellationToken ct)
    {
        var last = await TracksOf(groupId, releaseId).MaxAsync(t => (int?)t.Position, ct) ?? -1;
        db.Tracks.Add(new TrackEntity
        {
            Id = trackId, GroupId = groupId, ReleaseId = releaseId, Title = title, Position = last + 1,
            CreatedBy = createdBy, CreatedAt = DateTime.UtcNow,
        });
        await db.SaveChangesAsync(ct);
    }

    public async Task<bool> RenameTrack(Guid groupId, Guid releaseId, Guid trackId, string title, CancellationToken ct) =>
        await TracksOf(groupId, releaseId).Where(t => t.Id == trackId)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.Title, title), ct) > 0;

    public async Task<bool> DeleteTrack(Guid groupId, Guid releaseId, Guid trackId, CancellationToken ct) =>
        // Versions and comments cascade.
        await TracksOf(groupId, releaseId).Where(t => t.Id == trackId).ExecuteDeleteAsync(ct) > 0;

    public async Task AddPendingVersion(Guid trackId, Guid versionId, string objectKey, string fileName,
        string contentType, long sizeBytes, Guid uploadedBy, CancellationToken ct)
    {
        db.TrackVersions.Add(new TrackVersionEntity
        {
            Id = versionId, TrackId = trackId, ObjectKey = objectKey, FileName = fileName, ContentType = contentType,
            SizeBytes = sizeBytes, UploadedBy = uploadedBy, CreatedAt = DateTime.UtcNow,
        });
        await db.SaveChangesAsync(ct);
    }

    public Task<TrackVersionFile?> GetVersion(Guid groupId, Guid releaseId, Guid trackId, Guid versionId,
        CancellationToken ct) =>
        db.TrackVersions.AsNoTracking()
            .Where(v => v.Id == versionId && v.TrackId == trackId
                        && v.Track.ReleaseId == releaseId && v.Track.GroupId == groupId)
            .Select(v => new TrackVersionFile(v.Id, v.TrackId, v.ObjectKey, v.FileName, v.ContentType,
                v.SizeBytes, v.Number != null, v.DurationSeconds, v.Peaks))
            .FirstOrDefaultAsync(ct);

    public async Task CompleteVersion(Guid versionId, long sizeBytes, double durationSeconds, float[] peaks,
        CancellationToken ct)
    {
        var version = await db.TrackVersions.FirstAsync(v => v.Id == versionId, ct);
        version.SizeBytes = sizeBytes;
        version.DurationSeconds = durationSeconds;
        version.Peaks = peaks;
        version.CompletedAt = DateTime.UtcNow;
        // Two uploads finishing at once may pick the same number; the unique index refuses the second, which retries.
        for (var attempt = 0; ; attempt++)
        {
            version.Number = (await db.TrackVersions
                .Where(v => v.TrackId == version.TrackId)
                .MaxAsync(v => v.Number, ct) ?? 0) + 1;
            try
            {
                await db.SaveChangesAsync(ct);
                return;
            }
            catch (DbUpdateException) when (attempt < 3)
            {
            }
        }
    }

    public Task DeleteVersion(Guid versionId, CancellationToken ct) =>
        db.TrackVersions.Where(v => v.Id == versionId).ExecuteDeleteAsync(ct);

    private IQueryable<TrackCommentEntity> CommentsOf(Guid groupId, Guid releaseId, Guid trackId) =>
        db.TrackComments.AsNoTracking()
            .Where(c => c.Version.TrackId == trackId && c.Version.Track.ReleaseId == releaseId
                        && c.Version.Track.GroupId == groupId);

    // Filter and sort before this: EF cannot translate conditions on the projected record.
    private IQueryable<TrackComment> ToComments(IQueryable<TrackCommentEntity> comments) =>
        comments.Select(c => new TrackComment(c.Id, c.VersionId, c.Version.Number ?? 0, c.ParentId, c.Kind, c.StartSeconds,
            c.EndSeconds, c.Text, c.AuthorId,
            db.Users.Where(u => u.Id == c.AuthorId).Select(u => u.UserName).FirstOrDefault() ?? "",
            c.Resolved, c.CreatedAt, c.EditedAt));

    public Task<List<TrackComment>> GetComments(Guid groupId, Guid releaseId, Guid trackId, CancellationToken ct) =>
        ToComments(CommentsOf(groupId, releaseId, trackId).OrderBy(c => c.StartSeconds).ThenBy(c => c.CreatedAt))
            .ToListAsync(ct);

    public Task<TrackOwner?> GetOwner(Guid trackId, CancellationToken ct) =>
        db.Tracks.AsNoTracking().Where(t => t.Id == trackId)
            .Select(t => new TrackOwner(t.Title, t.Release.Title, t.CreatedBy)).FirstOrDefaultAsync(ct);

    public Task<TrackComment?> GetComment(Guid groupId, Guid releaseId, Guid trackId, Guid commentId,
        CancellationToken ct) =>
        ToComments(CommentsOf(groupId, releaseId, trackId).Where(c => c.Id == commentId)).FirstOrDefaultAsync(ct);

    public async Task AddComment(Guid commentId, Guid versionId, Guid? parentId, CommentKind kind,
        double startSeconds, double? endSeconds, string text, Guid authorId, CancellationToken ct)
    {
        db.TrackComments.Add(new TrackCommentEntity
        {
            Id = commentId, VersionId = versionId, ParentId = parentId, Kind = kind, StartSeconds = startSeconds,
            EndSeconds = endSeconds, Text = text, AuthorId = authorId, CreatedAt = DateTime.UtcNow,
        });
        await db.SaveChangesAsync(ct);
    }

    public async Task UpdateComment(Guid commentId, string? text, bool? resolved, CancellationToken ct)
    {
        var comment = await db.TrackComments.FirstAsync(c => c.Id == commentId, ct);
        // Resolving is not editing: only a real change of the words marks the comment edited.
        if (text is not null && text != comment.Text)
        {
            comment.Text = text;
            comment.EditedAt = DateTime.UtcNow;
        }
        if (resolved is not null) comment.Resolved = resolved.Value;
        await db.SaveChangesAsync(ct);
    }

    public Task DeleteComment(Guid commentId, CancellationToken ct) =>
        db.TrackComments.Where(c => c.Id == commentId).ExecuteDeleteAsync(ct);
}
