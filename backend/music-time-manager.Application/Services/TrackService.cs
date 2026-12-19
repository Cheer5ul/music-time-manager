using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Core.Errors;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Core.Result;

namespace music_time_manager.Application.Services;

public interface ITrackService
{
    Task<ResultT<List<TrackSummary>>> GetTracks(Guid groupId, Guid releaseId, CancellationToken ct);
    Task<ResultT<Guid>> CreateTrack(Guid groupId, Guid releaseId, string title, Guid userId, CancellationToken ct);
    Task<Result> RenameTrack(Guid groupId, Guid releaseId, Guid trackId, string title, CancellationToken ct);
    Task<Result> DeleteTrack(Guid groupId, Guid releaseId, Guid trackId, CancellationToken ct);

    Task<ResultT<UploadTicket>> RequestUpload(Guid groupId, Guid releaseId, Guid trackId, string fileName,
        string contentType, long sizeBytes, string contentMd5, Guid userId, CancellationToken ct);
    Task<Result> CompleteUpload(Guid groupId, Guid releaseId, Guid trackId, Guid versionId, double durationSeconds,
        float[]? peaks, CancellationToken ct);
    Task<Result> DeleteVersion(Guid groupId, Guid releaseId, Guid trackId, Guid versionId, CancellationToken ct);
    Task<ResultT<PlaybackInfo>> GetPlayback(Guid groupId, Guid releaseId, Guid trackId, Guid versionId,
        CancellationToken ct);

    Task<ResultT<List<TrackComment>>> GetComments(Guid groupId, Guid releaseId, Guid trackId, CancellationToken ct);
    Task<ResultT<Guid>> AddComment(Guid groupId, Guid releaseId, Guid trackId, Guid versionId, Guid? parentId,
        CommentKind kind, double startSeconds, double? endSeconds, string text, Guid userId, CancellationToken ct);
    Task<Result> UpdateComment(Guid groupId, Guid releaseId, Guid trackId, Guid commentId, string? text,
        bool? resolved, Guid userId, CancellationToken ct);
    Task<Result> DeleteComment(Guid groupId, Guid releaseId, Guid trackId, Guid commentId, Guid userId,
        CancellationToken ct);
}

/// <remarks>
/// Upload flow: RequestUpload stores a pending version and signs a PUT URL; the browser sends the file straight
/// to storage; CompleteUpload checks what arrived and only then numbers the version. Pending versions are never listed.
/// </remarks>
public class TrackService(ITrackRepository tracks, IReleaseRepository releases, IAudioStorage storage,
    IGroupRepository groups, ITelegramNotificationSender telegram) : ITrackService
{
    // Storage checks the signature when a PUT starts, so a slow upload may run past this; it only limits reuse.
    private static readonly TimeSpan UploadUrlLifetime = TimeSpan.FromMinutes(10);
    // Long enough to listen to a whole album session without the player losing its source.
    private static readonly TimeSpan PlayUrlLifetime = TimeSpan.FromHours(2);

    public async Task<ResultT<List<TrackSummary>>> GetTracks(Guid groupId, Guid releaseId, CancellationToken ct) =>
        await releases.Exists(groupId, releaseId, ct)
            ? ResultT<List<TrackSummary>>.Success(await tracks.GetTracks(groupId, releaseId, ct))
            : ResultT<List<TrackSummary>>.Failures([ReleaseErrors.NotFound(releaseId)]);

    public async Task<ResultT<Guid>> CreateTrack(Guid groupId, Guid releaseId, string title, Guid userId,
        CancellationToken ct)
    {
        if (TrackRules.CheckTitle(title) is { } error) return ResultT<Guid>.Failures([error]);
        if (!await releases.Exists(groupId, releaseId, ct))
            return ResultT<Guid>.Failures([ReleaseErrors.NotFound(releaseId)]);
        if (await tracks.CountTracks(groupId, releaseId, ct) >= TrackRules.MAX_TRACKS)
            return ResultT<Guid>.Failures([TrackErrors.TooManyTracks(TrackRules.MAX_TRACKS)]);

        var id = Guid.NewGuid();
        await tracks.CreateTrack(groupId, releaseId, id, title.Trim(), userId, ct);

        if (await tracks.GetOwner(id, ct) is { } track)
        {
            var (name, release) = (BotText.Clip(track.Title), BotText.Clip(track.ReleaseTitle));
            await telegram.NotifyProjectAsync(groups, groupId, userId, actor => new BotText(
                $"🎵 {actor} добавил трек «{name}» в релиз «{release}».",
                $"🎵 {actor} added the track “{name}” to the release “{release}”."), null, ct);
        }
        return ResultT<Guid>.Success(id);
    }

    public async Task<Result> RenameTrack(Guid groupId, Guid releaseId, Guid trackId, string title,
        CancellationToken ct)
    {
        if (TrackRules.CheckTitle(title) is { } error) return Result.Failures([error]);
        return await tracks.RenameTrack(groupId, releaseId, trackId, title.Trim(), ct)
            ? Result.Success
            : Result.Failures([TrackErrors.NotFound(trackId)]);
    }

    public async Task<Result> DeleteTrack(Guid groupId, Guid releaseId, Guid trackId, CancellationToken ct)
    {
        if (!await tracks.DeleteTrack(groupId, releaseId, trackId, ct))
            return Result.Failures([TrackErrors.NotFound(trackId)]);
        await storage.TryDeletePrefix(StorageKeys.Track(groupId, releaseId, trackId));
        return Result.Success;
    }

    public async Task<ResultT<UploadTicket>> RequestUpload(Guid groupId, Guid releaseId, Guid trackId,
        string fileName, string contentType, long sizeBytes, string contentMd5, Guid userId, CancellationToken ct)
    {
        if (!storage.IsConfigured) return ResultT<UploadTicket>.Failures([TrackErrors.StorageNotConfigured()]);
        if (TrackRules.CheckFile(fileName, contentType, sizeBytes) is { } error)
            return ResultT<UploadTicket>.Failures([error]);
        if (!TrackRules.IsMd5(contentMd5))
            return ResultT<UploadTicket>.Failures([TrackErrors.InvalidFile(TrackRules.MAX_FILE_BYTES / 1024 / 1024)]);
        if (!await tracks.TrackExists(groupId, releaseId, trackId, ct))
            return ResultT<UploadTicket>.Failures([TrackErrors.NotFound(trackId)]);

        var versionId = Guid.NewGuid();
        var name = Path.GetFileName(fileName.Trim());
        var key = StorageKeys.Version(groupId, releaseId, trackId, versionId, name);
        await tracks.AddPendingVersion(trackId, versionId, key, name, contentType, sizeBytes, userId, ct);
        var url = await storage.GetUploadUrl(key, contentType, sizeBytes, contentMd5, UploadUrlLifetime);
        return ResultT<UploadTicket>.Success(new UploadTicket(versionId, url, contentType));
    }

    public async Task<Result> CompleteUpload(Guid groupId, Guid releaseId, Guid trackId, Guid versionId,
        double durationSeconds, float[]? peaks, CancellationToken ct)
    {
        if (!storage.IsConfigured) return Result.Failures([TrackErrors.StorageNotConfigured()]);
        var version = await tracks.GetVersion(groupId, releaseId, trackId, versionId, ct);
        if (version is null || version.Ready) return Result.Failures([TrackErrors.VersionNotFound(versionId)]);
        if (TrackRules.CheckWaveform(durationSeconds, peaks) is { } error) return Result.Failures([error]);

        // The URL signs the declared size; checked again here in case the storage ignored it. Anything else goes.
        var stored = await storage.Find(version.ObjectKey, ct);
        if (stored is null || stored.SizeBytes != version.SizeBytes
                           || stored.SizeBytes is <= 0 or > TrackRules.MAX_FILE_BYTES
                           || !TrackRules.IsAudio(stored.ContentType)
                           || !TrackRules.LooksLikeAudio(await storage.ReadStart(version.ObjectKey, 16, ct)))
        {
            await tracks.DeleteVersion(versionId, ct);
            await storage.TryDeletePrefix(version.ObjectKey);
            return Result.Failures([TrackErrors.UploadMissing()]);
        }

        await tracks.CompleteVersion(versionId, stored.SizeBytes, durationSeconds, peaks!, ct);
        return Result.Success;
    }

    public async Task<Result> DeleteVersion(Guid groupId, Guid releaseId, Guid trackId, Guid versionId,
        CancellationToken ct)
    {
        var version = await tracks.GetVersion(groupId, releaseId, trackId, versionId, ct);
        if (version is null) return Result.Failures([TrackErrors.VersionNotFound(versionId)]);
        await tracks.DeleteVersion(versionId, ct);
        await storage.TryDeletePrefix(version.ObjectKey);
        return Result.Success;
    }

    public async Task<ResultT<PlaybackInfo>> GetPlayback(Guid groupId, Guid releaseId, Guid trackId, Guid versionId,
        CancellationToken ct)
    {
        if (!storage.IsConfigured) return ResultT<PlaybackInfo>.Failures([TrackErrors.StorageNotConfigured()]);
        var version = await tracks.GetVersion(groupId, releaseId, trackId, versionId, ct);
        if (version is not { Ready: true })
            return ResultT<PlaybackInfo>.Failures([TrackErrors.VersionNotFound(versionId)]);

        var play = await storage.GetDownloadUrl(version.ObjectKey, null, PlayUrlLifetime);
        var download = await storage.GetDownloadUrl(version.ObjectKey, version.FileName, PlayUrlLifetime);
        return ResultT<PlaybackInfo>.Success(new PlaybackInfo(play, download, version.DurationSeconds,
            version.Peaks ?? []));
    }

    public async Task<ResultT<List<TrackComment>>> GetComments(Guid groupId, Guid releaseId, Guid trackId,
        CancellationToken ct) =>
        await tracks.TrackExists(groupId, releaseId, trackId, ct)
            ? ResultT<List<TrackComment>>.Success(await tracks.GetComments(groupId, releaseId, trackId, ct))
            : ResultT<List<TrackComment>>.Failures([TrackErrors.NotFound(trackId)]);

    public async Task<ResultT<Guid>> AddComment(Guid groupId, Guid releaseId, Guid trackId, Guid versionId,
        Guid? parentId, CommentKind kind, double startSeconds, double? endSeconds, string text, Guid userId,
        CancellationToken ct)
    {
        if (parentId is { } pid)
        {
            // A reply sits on its thread's moment and version; replies to replies join the same thread.
            var parent = await tracks.GetComment(groupId, releaseId, trackId, pid, ct);
            if (parent is null) return ResultT<Guid>.Failures([TrackErrors.CommentNotFound(pid)]);
            // The kind belongs to the thread: a reply to praise is not a new thing to fix.
            (versionId, parentId, startSeconds, endSeconds, kind) =
                (parent.VersionId, parent.ParentId ?? parent.Id, parent.StartSeconds, parent.EndSeconds, parent.Kind);
        }

        var version = await tracks.GetVersion(groupId, releaseId, trackId, versionId, ct);
        if (version is not { Ready: true }) return ResultT<Guid>.Failures([TrackErrors.VersionNotFound(versionId)]);
        if (!Enum.IsDefined(kind)) return ResultT<Guid>.Failures([TrackErrors.InvalidComment(TrackRules.MAX_COMMENT_LENGTH)]);
        if (TrackRules.CheckComment(text, startSeconds, endSeconds, version.DurationSeconds) is { } error)
            return ResultT<Guid>.Failures([error]);

        var id = Guid.NewGuid();
        await tracks.AddComment(id, versionId, parentId, kind, startSeconds, endSeconds, text.Trim(), userId, ct);

        // Only whoever added the track hears about marks on it.
        if (await tracks.GetOwner(trackId, ct) is { } track && track.CreatedBy != userId)
        {
            var (name, at, words) = (BotText.Clip(track.Title), ProjectNotifications.Moment(startSeconds, endSeconds),
                BotText.Clip(text, 300));
            await telegram.NotifyProjectAsync(groups, groupId, userId, actor => parentId is not null
                ? new BotText($"💬 {actor} ответил в обсуждении трека «{name}» ({at}): {words}",
                    $"💬 {actor} replied on the track “{name}” ({at}): {words}")
                : kind == CommentKind.Praise
                    ? new BotText($"🔥 {actor} отметил классный момент в треке «{name}» ({at}): {words}",
                        $"🔥 {actor} marked a great moment in the track “{name}” ({at}): {words}")
                    : new BotText($"📝 {actor} оставил замечание к треку «{name}» ({at}): {words}",
                        $"📝 {actor} left a note on the track “{name}” ({at}): {words}"),
                track.CreatedBy, ct);
        }
        return ResultT<Guid>.Success(id);
    }

    public async Task<Result> UpdateComment(Guid groupId, Guid releaseId, Guid trackId, Guid commentId, string? text,
        bool? resolved, Guid userId, CancellationToken ct)
    {
        var comment = await tracks.GetComment(groupId, releaseId, trackId, commentId, ct);
        if (comment is null) return Result.Failures([TrackErrors.CommentNotFound(commentId)]);
        if (text is not null)
        {
            // Anyone in the project may mark a note fixed, but the words stay the author's.
            if (comment.AuthorId != userId) return Result.Failures([TrackErrors.NotCommentAuthor()]);
            if (string.IsNullOrWhiteSpace(text) || text.Trim().Length > TrackRules.MAX_COMMENT_LENGTH)
                return Result.Failures([TrackErrors.InvalidComment(TrackRules.MAX_COMMENT_LENGTH)]);
        }

        await tracks.UpdateComment(commentId, text?.Trim(), resolved, ct);
        return Result.Success;
    }

    public async Task<Result> DeleteComment(Guid groupId, Guid releaseId, Guid trackId, Guid commentId, Guid userId,
        CancellationToken ct)
    {
        var comment = await tracks.GetComment(groupId, releaseId, trackId, commentId, ct);
        if (comment is null) return Result.Failures([TrackErrors.CommentNotFound(commentId)]);
        if (comment.AuthorId != userId) return Result.Failures([TrackErrors.NotCommentAuthor()]);
        await tracks.DeleteComment(commentId, ct);
        return Result.Success;
    }
}
