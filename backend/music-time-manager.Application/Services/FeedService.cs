using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Core.Errors;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Core.Result;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Application.Services;

public interface IFeedService
{
    Task<FeedPage> GetPage(DateTime? before, Guid viewerId, CancellationToken ct);
    Task<ResultT<FeedPost>> GetPost(Guid postId, Guid viewerId, CancellationToken ct);
    Task<ResultT<CreatedPost>> CreatePost(string? text, IReadOnlyList<FeedMediaUpload>? media, Guid authorId,
        CancellationToken ct);
    Task<Result> Publish(Guid postId, Guid userId, CancellationToken ct);
    Task<Result> DeletePost(Guid postId, Guid userId, bool isSiteAdmin, CancellationToken ct);
    Task<Result> SetLike(Guid postId, Guid userId, bool liked, CancellationToken ct);
    Task<ResultT<List<FeedComment>>> GetComments(Guid postId, Guid viewerId, CancellationToken ct);
    Task<ResultT<Guid>> AddComment(Guid postId, string? text, Guid authorId, CancellationToken ct);
    Task<Result> DeleteComment(Guid postId, Guid commentId, Guid userId, bool isSiteAdmin, CancellationToken ct);
}

/// <remarks>
/// The feed is site-wide: every approved user reads and writes it (the site itself is invite-only).
/// Attachment flow as with track versions: CreatePost stores an unpublished post and signs one PUT URL per file,
/// the browser uploads straight to storage, Publish checks what arrived and only then shows the post.
/// </remarks>
public class FeedService(IFeedRepository feed, IAudioStorage storage) : IFeedService
{
    // Storage checks the signature when a PUT starts, so a slow video upload may run past this.
    private static readonly TimeSpan UploadUrlLifetime = TimeSpan.FromMinutes(10);
    // shortcut: a fresh signature per request; the frontend keeps the first URL per file so the browser cache
    // works. Sign with a fixed time window if traffic grows.
    private static readonly TimeSpan MediaUrlLifetime = TimeSpan.FromHours(2);
    private static readonly TimeSpan DraftLifetime = TimeSpan.FromHours(1);

    public async Task<FeedPage> GetPage(DateTime? before, Guid viewerId, CancellationToken ct)
    {
        // One extra row tells whether another page exists.
        var rows = await feed.GetPage(before, FeedRules.PAGE_SIZE + 1, viewerId, ct);
        var page = rows.Take(FeedRules.PAGE_SIZE).ToList();
        var posts = new List<FeedPost>(page.Count);
        foreach (var row in page) posts.Add(await ToPost(row));
        return new FeedPage(posts, rows.Count > FeedRules.PAGE_SIZE ? page[^1].PublishedAt : null);
    }

    public async Task<ResultT<FeedPost>> GetPost(Guid postId, Guid viewerId, CancellationToken ct) =>
        await feed.GetPost(postId, viewerId, ct) is { } row
            ? ResultT<FeedPost>.Success(await ToPost(row))
            : ResultT<FeedPost>.Failures([FeedErrors.PostNotFound(postId)]);

    private async Task<FeedPost> ToPost(FeedPostRow row)
    {
        var media = new List<FeedMedia>();
        // Without storage the text still shows; attachments cannot.
        if (storage.IsConfigured)
            foreach (var m in row.Media)
                media.Add(new FeedMedia(m.Id, m.Kind, await storage.GetDownloadUrl(m.ObjectKey, null, MediaUrlLifetime),
                    m.Width, m.Height, m.DurationSeconds, m.Peaks, m.FileName));
        return new FeedPost(row.Id, row.AuthorId, row.AuthorName, row.AuthorAvatarVersion, row.Text,
            row.PublishedAt, media, row.Likes, row.LikedByMe, row.Comments);
    }

    public async Task<ResultT<CreatedPost>> CreatePost(string? text, IReadOnlyList<FeedMediaUpload>? media,
        Guid authorId, CancellationToken ct)
    {
        media ??= [];
        if (FeedRules.CheckPost(text, media) is { } error) return ResultT<CreatedPost>.Failures([error]);
        if (media.Count > 0 && !storage.IsConfigured)
            return ResultT<CreatedPost>.Failures([TrackErrors.StorageNotConfigured()]);

        await DropStaleDrafts(authorId, ct);
        // Each draft holds signed upload URLs; a cap stops one account from reserving storage in bulk.
        if (media.Count > 0 && await feed.CountDrafts(authorId, ct) >= FeedRules.MAX_DRAFTS)
            return ResultT<CreatedPost>.Failures([FeedErrors.TooManyDrafts()]);

        var postId = Guid.NewGuid();
        var files = media.Select(m =>
        {
            var id = Guid.NewGuid();
            var key = StorageKeys.Media(postId, id, FeedRules.ExtensionFor(m.Kind, m.ContentType)!);
            var sized = m.Kind != MediaKind.Audio;
            return new FeedMediaFile(id, m.Kind, key, m.ContentType.ToLowerInvariant(), m.SizeBytes,
                sized ? m.Width : 0, sized ? m.Height : 0, m.Kind == MediaKind.Image ? 0 : m.DurationSeconds,
                m.Peaks, m.Kind == MediaKind.Audio ? Path.GetFileName(m.FileName!.Trim()) : null);
        }).ToList();
        await feed.CreatePost(postId, authorId, text?.Trim() ?? "", files, publish: files.Count == 0, ct);

        var tickets = new List<FeedMediaTicket>(files.Count);
        for (var i = 0; i < files.Count; i++)
            tickets.Add(new FeedMediaTicket(files[i].Id,
                await storage.GetUploadUrl(files[i].ObjectKey, files[i].ContentType, files[i].SizeBytes,
                    media[i].ContentMd5, UploadUrlLifetime),
                files[i].ContentType));
        return ResultT<CreatedPost>.Success(new CreatedPost(postId, tickets));
    }

    /// <summary>A post whose files never arrived (tab closed mid-upload) is removed on the author's next post.</summary>
    private async Task DropStaleDrafts(Guid authorId, CancellationToken ct)
    {
        foreach (var id in await feed.GetStaleDrafts(authorId, DateTime.UtcNow - DraftLifetime, ct))
        {
            await feed.DeletePost(id, ct);
            await storage.TryDeletePrefix(StorageKeys.Post(id));
        }
    }

    public async Task<Result> Publish(Guid postId, Guid userId, CancellationToken ct)
    {
        var draft = await feed.GetDraft(postId, ct);
        if (draft is not { Published: false } d || d.AuthorId != userId)
            return Result.Failures([FeedErrors.PostNotFound(postId)]);
        if (!storage.IsConfigured) return Result.Failures([TrackErrors.StorageNotConfigured()]);

        foreach (var file in d.Media)
        {
            // The URL signs the size and MD5; checked again in case the storage ignored them.
            var stored = await storage.Find(file.ObjectKey, ct);
            if (stored is null || stored.SizeBytes != file.SizeBytes
                               || !string.Equals(stored.ContentType, file.ContentType, StringComparison.OrdinalIgnoreCase)
                               || !FeedRules.LooksLike(file.Kind, await storage.ReadStart(file.ObjectKey, 16, ct)))
            {
                await feed.DeletePost(postId, ct);
                await storage.TryDeletePrefix(StorageKeys.Post(postId));
                return Result.Failures([FeedErrors.UploadMissing()]);
            }
        }

        await feed.Publish(postId, ct);
        return Result.Success;
    }

    public async Task<Result> DeletePost(Guid postId, Guid userId, bool isSiteAdmin, CancellationToken ct)
    {
        var draft = await feed.GetDraft(postId, ct);
        // Someone else's unpublished post does not exist for anyone but its author.
        if (draft is not { } d || !d.Published && d.AuthorId != userId)
            return Result.Failures([FeedErrors.PostNotFound(postId)]);
        if (d.AuthorId != userId && !isSiteAdmin) return Result.Failures([FeedErrors.NotAuthor()]);

        await feed.DeletePost(postId, ct);
        await storage.TryDeletePrefix(StorageKeys.Post(postId));
        return Result.Success;
    }

    public async Task<Result> SetLike(Guid postId, Guid userId, bool liked, CancellationToken ct)
    {
        if (await feed.GetPost(postId, userId, ct) is null) return Result.Failures([FeedErrors.PostNotFound(postId)]);
        await feed.SetLike(postId, userId, liked, ct);
        return Result.Success;
    }

    public async Task<ResultT<List<FeedComment>>> GetComments(Guid postId, Guid viewerId, CancellationToken ct) =>
        await feed.GetPost(postId, viewerId, ct) is null
            ? ResultT<List<FeedComment>>.Failures([FeedErrors.PostNotFound(postId)])
            : ResultT<List<FeedComment>>.Success(await feed.GetComments(postId, ct));

    public async Task<ResultT<Guid>> AddComment(Guid postId, string? text, Guid authorId, CancellationToken ct)
    {
        if (FeedRules.CheckComment(text) is { } error) return ResultT<Guid>.Failures([error]);
        if (await feed.GetPost(postId, authorId, ct) is null)
            return ResultT<Guid>.Failures([FeedErrors.PostNotFound(postId)]);
        var id = Guid.NewGuid();
        await feed.AddComment(id, postId, authorId, text!.Trim(), ct);
        return ResultT<Guid>.Success(id);
    }

    public async Task<Result> DeleteComment(Guid postId, Guid commentId, Guid userId, bool isSiteAdmin,
        CancellationToken ct)
    {
        var comment = await feed.GetComment(postId, commentId, ct);
        if (comment is null) return Result.Failures([FeedErrors.CommentNotFound(commentId)]);
        if (comment.AuthorId != userId && !isSiteAdmin) return Result.Failures([FeedErrors.NotAuthor()]);
        await feed.DeleteComment(commentId, ct);
        return Result.Success;
    }
}
