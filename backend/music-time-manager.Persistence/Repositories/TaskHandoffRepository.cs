using Microsoft.EntityFrameworkCore;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Persistence.Entities;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Persistence.Repositories;

public class TaskHandoffRepository(MusicTimeManagerDbContext db) : ITaskHandoffRepository
{
    // Filter and sort before this: EF cannot translate conditions on the projected record.
    private IQueryable<TaskHandoffRow> ToRows(IQueryable<TaskHandoffEntity> handoffs, Guid viewerId) =>
        from h in handoffs
        join f in db.Users on h.FromUserId equals f.Id into froms
        from f in froms.DefaultIfEmpty()
        join t in db.Users on h.ToUserId equals t.Id into tos
        from t in tos.DefaultIfEmpty()
        select new TaskHandoffRow(h.Id, h.TaskId, h.Task.Title, h.Task.GroupId!.Value, h.Task.Group!.Name,
            h.Kind, h.State, h.FromUserId, f == null ? "" : f.UserName, h.ToUserId, t == null ? null : t.UserName,
            h.CreatedAt, h.ResolvedAt,
            h.State == HandoffState.Open && h.Task.Status != Status.Done &&
            (h.Kind == HandoffKind.Offer
                ? h.ToUserId == viewerId
                : h.FromUserId != viewerId && !h.Task.TaskAssignees.Any(a => a.UserId == viewerId)));

    public Task<TaskHandoffRow?> Get(Guid groupId, Guid handoffId, Guid viewerId, CancellationToken ct) =>
        ToRows(db.TaskHandoffs.AsNoTracking().Where(h => h.Id == handoffId && h.Task.GroupId == groupId), viewerId)
            .FirstOrDefaultAsync(ct);

    public Task<List<TaskHandoffRow>> GetForTask(Guid taskId, Guid viewerId, CancellationToken ct) =>
        ToRows(db.TaskHandoffs.AsNoTracking().Where(h => h.TaskId == taskId).OrderBy(h => h.CreatedAt), viewerId)
            .ToListAsync(ct);

    public Task<List<TaskHandoffRow>> GetInbox(Guid userId, DateTime since, int count, CancellationToken ct)
    {
        var myGroups = db.GroupMembers.Where(m => m.UserId == userId).Select(m => m.GroupId);
        var handoffs = db.TaskHandoffs.AsNoTracking()
            // Only projects I am still in: leaving a project hides its tasks here too.
            .Where(h => (h.ResolvedAt ?? h.CreatedAt) >= since && myGroups.Contains(h.Task.GroupId!.Value) && (
                // Offered to me.
                (h.Kind == HandoffKind.Offer && h.ToUserId == userId)
                // Someone answered my offer or took the task I dropped.
                || (h.FromUserId == userId && (h.State == HandoffState.Accepted || h.State == HandoffState.Declined))
                // Someone in my project cannot do a task.
                || (h.Kind == HandoffKind.Drop && h.FromUserId != userId)))
            // By creation, not by latest activity: answering must not reorder the list under the cursor.
            .OrderByDescending(h => h.CreatedAt)
            .Take(count);
        return ToRows(handoffs, userId).ToListAsync(ct);
    }

    public async Task<List<ActivityRow>> GetActivity(Guid userId, DateTime since, int count, CancellationToken ct)
    {
        // Only projects I am in now, and only what happened after I joined: a newcomer is not flooded with history.
        var mine = db.GroupMembers.Where(m => m.UserId == userId && !m.Group.IsPersonal);

        var releases = await (
            from r in db.Releases.AsNoTracking()
            join m in mine on r.GroupId equals m.GroupId
            join u in db.Users on r.CreatedBy equals u.Id into us
            from u in us.DefaultIfEmpty()
            where r.CreatedBy != userId && r.CreatedAt >= since && r.CreatedAt >= m.JoinedAt
            orderby r.CreatedAt descending
            select new ActivityRow(r.Id, ActivityKind.Release, r.GroupId, m.Group.Name, r.Id, r.Title, r.Title,
                null, null, null, r.CreatedBy, u == null ? "" : u.UserName, r.CreatedAt)
        ).Take(count).ToListAsync(ct);

        var tracks = await (
            from t in db.Tracks.AsNoTracking()
            join m in mine on t.GroupId equals m.GroupId
            join u in db.Users on t.CreatedBy equals u.Id into us
            from u in us.DefaultIfEmpty()
            where t.CreatedBy != userId && t.CreatedAt >= since && t.CreatedAt >= m.JoinedAt
            orderby t.CreatedAt descending
            select new ActivityRow(t.Id, ActivityKind.Track, t.GroupId, m.Group.Name, t.ReleaseId, t.Release.Title,
                t.Title, null, null, null, t.CreatedBy, u == null ? "" : u.UserName, t.CreatedAt)
        ).Take(count).ToListAsync(ct);

        var marks = await (
            from c in db.TrackComments.AsNoTracking()
            join m in mine on c.Version.Track.GroupId equals m.GroupId
            join u in db.Users on c.AuthorId equals u.Id into us
            from u in us.DefaultIfEmpty()
            where c.Version.Track.CreatedBy == userId && c.AuthorId != userId && c.CreatedAt >= since
            orderby c.CreatedAt descending
            select new ActivityRow(c.Id, c.Kind == CommentKind.Praise ? ActivityKind.Praise : ActivityKind.Note,
                c.Version.Track.GroupId, m.Group.Name, c.Version.Track.ReleaseId, c.Version.Track.Release.Title,
                c.Version.Track.Title, c.Text, c.StartSeconds, c.EndSeconds, c.AuthorId,
                u == null ? "" : u.UserName, c.CreatedAt)
        ).Take(count).ToListAsync(ct);

        var beatComments = await (
            from c in db.BeatComments.AsNoTracking()
            join m in mine on c.Beat.GroupId equals m.GroupId
            join u in db.Users on c.AuthorId equals u.Id into us
            from u in us.DefaultIfEmpty()
            where c.Beat.UploadedBy == userId && c.AuthorId != userId && c.CreatedAt >= since
            orderby c.CreatedAt descending
            select new ActivityRow(c.Id, ActivityKind.BeatComment, c.Beat.GroupId, m.Group.Name, null, null,
                c.Beat.Title, c.Text, null, null, c.AuthorId, u == null ? "" : u.UserName, c.CreatedAt)
        ).Take(count).ToListAsync(ct);

        return releases.Concat(tracks).Concat(marks).Concat(beatComments)
            .OrderByDescending(a => a.CreatedAt).Take(count).ToList();
    }

    public Task<bool> HasOpenOffer(Guid taskId, Guid fromUserId, CancellationToken ct) =>
        db.TaskHandoffs.AnyAsync(h => h.TaskId == taskId && h.FromUserId == fromUserId
                                      && h.Kind == HandoffKind.Offer && h.State == HandoffState.Open, ct);

    public async Task AddOffer(Guid handoffId, Guid taskId, Guid fromUserId, Guid toUserId, CancellationToken ct)
    {
        db.TaskHandoffs.Add(new TaskHandoffEntity
        {
            Id = handoffId, TaskId = taskId, Kind = HandoffKind.Offer, State = HandoffState.Open,
            FromUserId = fromUserId, ToUserId = toUserId, CreatedAt = DateTime.UtcNow,
        });
        await db.SaveChangesAsync(ct);
    }

    public Task AddDrop(Guid handoffId, Guid taskId, Guid userId, CancellationToken ct) =>
        db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var now = DateTime.UtcNow;
            await db.TaskAssignees.Where(a => a.TaskId == taskId && a.UserId == userId).ExecuteDeleteAsync(ct);
            await db.TaskHandoffs
                .Where(h => h.TaskId == taskId && h.FromUserId == userId
                            && h.Kind == HandoffKind.Offer && h.State == HandoffState.Open)
                .ExecuteUpdateAsync(s => s.SetProperty(h => h.State, HandoffState.Cancelled)
                    .SetProperty(h => h.ResolvedAt, now), ct);
            db.TaskHandoffs.Add(new TaskHandoffEntity
            {
                Id = handoffId, TaskId = taskId, Kind = HandoffKind.Drop, State = HandoffState.Open,
                FromUserId = userId, CreatedAt = now,
            });
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        });

    public Task<bool> Resolve(Guid handoffId, HandoffState state, Guid? assignTo, Guid? unassign,
        CancellationToken ct) =>
        db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            var now = DateTime.UtcNow;
            // The State condition makes the first answer win: a concurrent one updates no row.
            var changed = await db.TaskHandoffs
                .Where(h => h.Id == handoffId && h.State == HandoffState.Open)
                .ExecuteUpdateAsync(s => s.SetProperty(h => h.State, state)
                    .SetProperty(h => h.ResolvedAt, now)
                    .SetProperty(h => h.ToUserId, h => assignTo ?? h.ToUserId), ct);
            if (changed == 0) return false;

            var taskId = await db.TaskHandoffs.Where(h => h.Id == handoffId).Select(h => h.TaskId).FirstAsync(ct);
            if (unassign is { } u)
                await db.TaskAssignees.Where(a => a.TaskId == taskId && a.UserId == u).ExecuteDeleteAsync(ct);
            if (assignTo is { } to && !await db.TaskAssignees.AnyAsync(a => a.TaskId == taskId && a.UserId == to, ct))
            {
                db.TaskAssignees.Add(new TaskAssigneeEntity { TaskId = taskId, UserId = to });
                await db.SaveChangesAsync(ct);
            }
            await tx.CommitAsync(ct);
            return true;
        });

    public Task<DateTime?> GetSeenAt(Guid userId, CancellationToken ct) =>
        db.Users.Where(u => u.Id == userId).Select(u => u.NotificationsSeenAt).FirstOrDefaultAsync(ct);

    public Task SetSeenAt(Guid userId, DateTime at, CancellationToken ct) =>
        db.Users.Where(u => u.Id == userId).ExecuteUpdateAsync(s => s.SetProperty(u => u.NotificationsSeenAt, at), ct);
}
