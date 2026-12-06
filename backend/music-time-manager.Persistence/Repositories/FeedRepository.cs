using Microsoft.EntityFrameworkCore;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Persistence.Entities;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Persistence.Repositories;

public class FeedRepository(MusicTimeManagerDbContext db) : IFeedRepository
{
    private IQueryable<FeedPostEntity> Published => db.FeedPosts.AsNoTracking().Where(p => p.PublishedAt != null);

    // Filter and sort before this: EF cannot translate conditions on the projected record.
    private IQueryable<FeedPostRow> ToRows(IQueryable<FeedPostEntity> posts, Guid viewerId) =>
        from p in posts
        join u in db.Users on p.AuthorId equals u.Id into authors
        from u in authors.DefaultIfEmpty()
        select new FeedPostRow(p.Id, p.AuthorId, u == null ? "" : u.UserName, u == null ? null : u.AvatarVersion,
            p.Text, p.PublishedAt!.Value,
            p.Media.OrderBy(f => f.Position)
                .Select(f => new FeedMediaFile(f.Id, f.Kind, f.ObjectKey, f.ContentType, f.SizeBytes, f.Width, f.Height,
                    f.DurationSeconds, f.Peaks, f.FileName))
                .ToList(),
            p.Likes.Count, p.Likes.Any(l => l.UserId == viewerId), p.Comments.Count);

    public Task<List<FeedPostRow>> GetPage(DateTime? before, int count, Guid viewerId, CancellationToken ct)
    {
        var posts = Published;
        if (before is { } b) posts = posts.Where(p => p.PublishedAt < b);
        return ToRows(posts.OrderByDescending(p => p.PublishedAt).Take(count), viewerId).ToListAsync(ct);
    }

    public Task<FeedPostRow?> GetPost(Guid postId, Guid viewerId, CancellationToken ct) =>
        ToRows(Published.Where(p => p.Id == postId), viewerId).FirstOrDefaultAsync(ct);

    public async Task CreatePost(Guid postId, Guid authorId, string text, IReadOnlyList<FeedMediaFile> media,
        bool publish, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        db.FeedPosts.Add(new FeedPostEntity
        {
            Id = postId, AuthorId = authorId, Text = text, CreatedAt = now, PublishedAt = publish ? now : null,
            Media = media.Select((f, i) => new FeedMediaEntity
            {
                Id = f.Id, Position = i, Kind = f.Kind, ObjectKey = f.ObjectKey, ContentType = f.ContentType,
                SizeBytes = f.SizeBytes, Width = f.Width, Height = f.Height, DurationSeconds = f.DurationSeconds,
                Peaks = f.Peaks, FileName = f.FileName,
            }).ToList(),
        });
        await db.SaveChangesAsync(ct);
    }

    public async Task<(Guid AuthorId, bool Published, List<FeedMediaFile> Media)?> GetDraft(Guid postId,
        CancellationToken ct)
    {
        var post = await db.FeedPosts.AsNoTracking().Where(p => p.Id == postId)
            .Select(p => new
            {
                p.AuthorId,
                Published = p.PublishedAt != null,
                Media = p.Media.OrderBy(f => f.Position)
                    .Select(f => new FeedMediaFile(f.Id, f.Kind, f.ObjectKey, f.ContentType, f.SizeBytes, f.Width, f.Height,
                    f.DurationSeconds, f.Peaks, f.FileName))
                    .ToList(),
            })
            .FirstOrDefaultAsync(ct);
        return post is null ? null : (post.AuthorId, post.Published, post.Media);
    }

    public Task Publish(Guid postId, CancellationToken ct) =>
        db.FeedPosts.Where(p => p.Id == postId)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.PublishedAt, DateTime.UtcNow), ct);

    public Task DeletePost(Guid postId, CancellationToken ct) =>
        // Attachments, likes and comments cascade.
        db.FeedPosts.Where(p => p.Id == postId).ExecuteDeleteAsync(ct);

    public Task<List<Guid>> GetStaleDrafts(Guid authorId, DateTime createdBefore, CancellationToken ct) =>
        db.FeedPosts.Where(p => p.AuthorId == authorId && p.PublishedAt == null && p.CreatedAt < createdBefore)
            .Select(p => p.Id).ToListAsync(ct);

    public Task<int> CountDrafts(Guid authorId, CancellationToken ct) =>
        db.FeedPosts.CountAsync(p => p.AuthorId == authorId && p.PublishedAt == null, ct);

    public async Task SetLike(Guid postId, Guid userId, bool liked, CancellationToken ct)
    {
        if (!liked)
        {
            await db.FeedLikes.Where(l => l.PostId == postId && l.UserId == userId).ExecuteDeleteAsync(ct);
            return;
        }
        // Insert-if-absent in one statement: a double click must not fail on the primary key.
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"""INSERT INTO "FeedLikes" ("PostId", "UserId", "CreatedAt") VALUES ({postId}, {userId}, {DateTime.UtcNow}) ON CONFLICT DO NOTHING""",
            ct);
    }

    private IQueryable<FeedComment> CommentsOf(Guid postId, Guid? commentId = null) =>
        from c in db.FeedComments.AsNoTracking()
        where c.PostId == postId && c.Post.PublishedAt != null && (commentId == null || c.Id == commentId)
        join u in db.Users on c.AuthorId equals u.Id into authors
        from u in authors.DefaultIfEmpty()
        orderby c.CreatedAt
        select new FeedComment(c.Id, c.AuthorId, u == null ? "" : u.UserName, u == null ? null : u.AvatarVersion,
            c.Text, c.CreatedAt);

    public Task<List<FeedComment>> GetComments(Guid postId, CancellationToken ct) => CommentsOf(postId).ToListAsync(ct);

    public Task<FeedComment?> GetComment(Guid postId, Guid commentId, CancellationToken ct) =>
        CommentsOf(postId, commentId).FirstOrDefaultAsync(ct);

    public async Task AddComment(Guid commentId, Guid postId, Guid authorId, string text, CancellationToken ct)
    {
        db.FeedComments.Add(new FeedCommentEntity
        {
            Id = commentId, PostId = postId, AuthorId = authorId, Text = text, CreatedAt = DateTime.UtcNow,
        });
        await db.SaveChangesAsync(ct);
    }

    public Task DeleteComment(Guid commentId, CancellationToken ct) =>
        db.FeedComments.Where(c => c.Id == commentId).ExecuteDeleteAsync(ct);
}
