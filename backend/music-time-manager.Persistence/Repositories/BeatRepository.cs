using Microsoft.EntityFrameworkCore;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Persistence.Entities;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Persistence.Repositories;

public class BeatRepository(MusicTimeManagerDbContext db) : IBeatRepository
{
    private IQueryable<BeatEntity> BeatsOf(Guid groupId) => db.Beats.Where(b => b.GroupId == groupId);

    public Task<List<Beat>> GetBeats(Guid groupId, CancellationToken ct) =>
        BeatsOf(groupId).AsNoTracking()
            .Where(b => b.CompletedAt != null)
            .OrderByDescending(b => b.CompletedAt)
            .Select(b => new Beat(b.Id, b.Title, b.Bpm, b.Key, b.Comment, b.Rework, b.FileName, b.SizeBytes, b.DurationSeconds,
                b.UploadedBy,
                db.Users.Where(u => u.Id == b.UploadedBy).Select(u => u.UserName).FirstOrDefault() ?? "",
                b.CompletedAt!.Value, b.TakenBy,
                db.Users.Where(u => u.Id == b.TakenBy).Select(u => u.UserName).FirstOrDefault(),
                b.TakenAt, b.Comments.Count))
            .ToListAsync(ct);

    public Task<int> CountBeats(Guid groupId, CancellationToken ct) => BeatsOf(groupId).CountAsync(ct);

    public Task<BeatFile?> GetFile(Guid groupId, Guid beatId, CancellationToken ct) =>
        BeatsOf(groupId).AsNoTracking().Where(b => b.Id == beatId)
            .Select(b => new BeatFile(b.Id, b.Title, b.ObjectKey, b.FileName, b.ContentType, b.SizeBytes,
                b.CompletedAt != null, b.DurationSeconds, b.Peaks, b.UploadedBy, b.TakenBy))
            .FirstOrDefaultAsync(ct);

    public async Task AddPending(Guid groupId, Guid beatId, BeatUpload upload, string objectKey, Guid uploadedBy,
        CancellationToken ct)
    {
        db.Beats.Add(new BeatEntity
        {
            Id = beatId, GroupId = groupId, Title = upload.Title, Bpm = upload.Bpm, Key = upload.Key,
            Comment = upload.Comment, Rework = upload.Rework,
            ObjectKey = objectKey, FileName = upload.FileName, ContentType = upload.ContentType,
            SizeBytes = upload.SizeBytes, UploadedBy = uploadedBy, CreatedAt = DateTime.UtcNow,
        });
        await db.SaveChangesAsync(ct);
    }

    public Task Complete(Guid beatId, long sizeBytes, double durationSeconds, float[] peaks, CancellationToken ct) =>
        db.Beats.Where(b => b.Id == beatId).ExecuteUpdateAsync(s => s
            .SetProperty(b => b.SizeBytes, sizeBytes)
            .SetProperty(b => b.DurationSeconds, durationSeconds)
            .SetProperty(b => b.Peaks, peaks)
            .SetProperty(b => b.CompletedAt, DateTime.UtcNow), ct);

    public Task<List<Guid>> GetStalePending(Guid groupId, DateTime createdBefore, CancellationToken ct) =>
        BeatsOf(groupId).Where(b => b.CompletedAt == null && b.CreatedAt < createdBefore)
            .Select(b => b.Id).ToListAsync(ct);

    public async Task<bool> Update(Guid groupId, Guid beatId, string title, int? bpm, string? key, string? comment,
        bool rework, CancellationToken ct) =>
        await BeatsOf(groupId).Where(b => b.Id == beatId && b.CompletedAt != null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(b => b.Title, title)
                .SetProperty(b => b.Bpm, bpm)
                .SetProperty(b => b.Key, key)
                .SetProperty(b => b.Comment, comment)
                .SetProperty(b => b.Rework, rework), ct) > 0;

    // One conditional UPDATE: two members pressing "take" at once cannot both get the beat.
    public async Task<bool> Take(Guid groupId, Guid beatId, Guid userId, CancellationToken ct) =>
        await BeatsOf(groupId).Where(b => b.Id == beatId && b.CompletedAt != null && b.TakenBy == null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(b => b.TakenBy, userId)
                .SetProperty(b => b.TakenAt, DateTime.UtcNow), ct) > 0;

    public Task Free(Guid beatId, CancellationToken ct) =>
        db.Beats.Where(b => b.Id == beatId).ExecuteUpdateAsync(s => s
            .SetProperty(b => b.TakenBy, (Guid?)null)
            .SetProperty(b => b.TakenAt, (DateTime?)null), ct);

    public async Task<bool> Delete(Guid groupId, Guid beatId, CancellationToken ct) =>
        await BeatsOf(groupId).Where(b => b.Id == beatId).ExecuteDeleteAsync(ct) > 0;

    private IQueryable<BeatComment> CommentsOf(Guid groupId, Guid beatId, Guid? commentId = null) =>
        from c in db.BeatComments.AsNoTracking()
        where c.BeatId == beatId && c.Beat.GroupId == groupId && c.Beat.CompletedAt != null
              && (commentId == null || c.Id == commentId)
        join u in db.Users on c.AuthorId equals u.Id into authors
        from u in authors.DefaultIfEmpty()
        orderby c.CreatedAt
        select new BeatComment(c.Id, c.AuthorId, u == null ? "" : u.UserName, u == null ? null : u.AvatarVersion,
            c.Text, c.CreatedAt);

    public Task<List<BeatComment>> GetComments(Guid groupId, Guid beatId, CancellationToken ct) =>
        CommentsOf(groupId, beatId).ToListAsync(ct);

    public Task<BeatComment?> GetComment(Guid groupId, Guid beatId, Guid commentId, CancellationToken ct) =>
        CommentsOf(groupId, beatId, commentId).FirstOrDefaultAsync(ct);

    public async Task AddComment(Guid commentId, Guid beatId, Guid authorId, string text, CancellationToken ct)
    {
        db.BeatComments.Add(new BeatCommentEntity
        {
            Id = commentId, BeatId = beatId, AuthorId = authorId, Text = text, CreatedAt = DateTime.UtcNow,
        });
        await db.SaveChangesAsync(ct);
    }

    public Task DeleteComment(Guid commentId, CancellationToken ct) =>
        db.BeatComments.Where(c => c.Id == commentId).ExecuteDeleteAsync(ct);
}
