using music_time_manager.Core.Models;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Core.Interfaces;

public interface IFeedRepository
{
    /// <summary>Published posts before the given time, newest first.</summary>
    Task<List<FeedPostRow>> GetPage(DateTime? before, int count, Guid viewerId, CancellationToken ct);
    Task<FeedPostRow?> GetPost(Guid postId, Guid viewerId, CancellationToken ct);
    /// <summary>Attachments given: the post stays unpublished until Publish.</summary>
    Task CreatePost(Guid postId, Guid authorId, string text, IReadOnlyList<FeedMediaFile> media, bool publish,
        CancellationToken ct);
    /// <summary>Author and attachments of a post, published or not; null when there is none.</summary>
    Task<(Guid AuthorId, bool Published, List<FeedMediaFile> Media)?> GetDraft(Guid postId, CancellationToken ct);
    Task Publish(Guid postId, CancellationToken ct);
    Task DeletePost(Guid postId, CancellationToken ct);
    /// <summary>Unpublished posts of the author created before the given time: abandoned uploads.</summary>
    Task<List<Guid>> GetStaleDrafts(Guid authorId, DateTime createdBefore, CancellationToken ct);
    Task<int> CountDrafts(Guid authorId, CancellationToken ct);

    Task SetLike(Guid postId, Guid userId, bool liked, CancellationToken ct);

    Task<List<FeedComment>> GetComments(Guid postId, CancellationToken ct);
    Task<FeedComment?> GetComment(Guid postId, Guid commentId, CancellationToken ct);
    Task AddComment(Guid commentId, Guid postId, Guid authorId, string text, CancellationToken ct);
    Task DeleteComment(Guid commentId, CancellationToken ct);
}
