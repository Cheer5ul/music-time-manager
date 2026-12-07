using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Core.Errors;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Core.Result;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Application.Services;

public interface IBeatService
{
    Task<ResultT<List<Beat>>> GetBeats(Guid groupId, CancellationToken ct);
    Task<ResultT<BeatTicket>> AddBeat(Guid groupId, BeatUpload upload, Guid userId, CancellationToken ct);
    Task<Result> CompleteUpload(Guid groupId, Guid beatId, double durationSeconds, float[]? peaks, CancellationToken ct);
    Task<Result> UpdateBeat(Guid groupId, Guid beatId, string title, int? bpm, string? key, CancellationToken ct);
    Task<Result> Take(Guid groupId, Guid beatId, Guid userId, CancellationToken ct);
    Task<Result> Free(Guid groupId, Guid beatId, Guid userId, CancellationToken ct);
    Task<Result> DeleteBeat(Guid groupId, Guid beatId, CancellationToken ct);
    Task<ResultT<PlaybackInfo>> GetPlayback(Guid groupId, Guid beatId, CancellationToken ct);
    Task<ResultT<Guid>> ShareToFeed(Guid groupId, Guid beatId, string? text, Guid userId, CancellationToken ct);
}

/// <remarks>
/// Free beats of a project, waiting for someone to write on them. Upload flow as with track versions:
/// AddBeat stores a pending beat and signs a PUT URL, CompleteUpload checks what arrived and only then lists it.
/// </remarks>
public class BeatService(IBeatRepository beats, IFeedRepository feed, IAudioStorage storage) : IBeatService
{
    private static readonly TimeSpan UploadUrlLifetime = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan PlayUrlLifetime = TimeSpan.FromHours(2);
    private static readonly TimeSpan PendingLifetime = TimeSpan.FromHours(1);

    public async Task<ResultT<List<Beat>>> GetBeats(Guid groupId, CancellationToken ct) =>
        ResultT<List<Beat>>.Success(await beats.GetBeats(groupId, ct));

    public async Task<ResultT<BeatTicket>> AddBeat(Guid groupId, BeatUpload upload, Guid userId, CancellationToken ct)
    {
        if (!storage.IsConfigured) return ResultT<BeatTicket>.Failures([TrackErrors.StorageNotConfigured()]);
        var key = string.IsNullOrWhiteSpace(upload.Key) ? null : upload.Key.Trim();
        if (BeatRules.CheckDetails(upload.Title, upload.Bpm, key) is { } invalid)
            return ResultT<BeatTicket>.Failures([invalid]);
        if (BeatRules.CheckFile(upload.FileName, upload.ContentType, upload.SizeBytes) is { } badFile)
            return ResultT<BeatTicket>.Failures([badFile]);
        if (!TrackRules.IsMd5(upload.ContentMd5))
            return ResultT<BeatTicket>.Failures([BeatErrors.InvalidFile(FeedRules.MaxBytes(MediaKind.Audio) / 1024 / 1024)]);

        await DropStalePending(groupId, ct);
        if (await beats.CountBeats(groupId, ct) >= BeatRules.MAX_BEATS)
            return ResultT<BeatTicket>.Failures([BeatErrors.TooManyBeats(BeatRules.MAX_BEATS)]);

        var beatId = Guid.NewGuid();
        var fileName = Path.GetFileName(upload.FileName.Trim());
        var contentType = upload.ContentType.ToLowerInvariant();
        var objectKey = StorageKeys.Beat(groupId, beatId, fileName);
        await beats.AddPending(groupId, beatId,
            upload with { Title = upload.Title.Trim(), Key = key, FileName = fileName, ContentType = contentType },
            objectKey, userId, ct);
        var url = await storage.GetUploadUrl(objectKey, contentType, upload.SizeBytes, upload.ContentMd5,
            UploadUrlLifetime);
        return ResultT<BeatTicket>.Success(new BeatTicket(beatId, url, contentType));
    }

    /// <summary>A beat whose file never arrived (tab closed mid-upload) is removed on the project's next upload.</summary>
    private async Task DropStalePending(Guid groupId, CancellationToken ct)
    {
        foreach (var id in await beats.GetStalePending(groupId, DateTime.UtcNow - PendingLifetime, ct))
        {
            var file = await beats.GetFile(groupId, id, ct);
            await beats.Delete(groupId, id, ct);
            if (file is not null) await storage.TryDeletePrefix(file.ObjectKey);
        }
    }

    public async Task<Result> CompleteUpload(Guid groupId, Guid beatId, double durationSeconds, float[]? peaks,
        CancellationToken ct)
    {
        if (!storage.IsConfigured) return Result.Failures([TrackErrors.StorageNotConfigured()]);
        var beat = await beats.GetFile(groupId, beatId, ct);
        if (beat is null || beat.Ready) return Result.Failures([BeatErrors.NotFound(beatId)]);
        if (TrackRules.CheckWaveform(durationSeconds, peaks) is { } error) return Result.Failures([error]);

        // The URL signs size and MD5; checked again in case the storage ignored them.
        var stored = await storage.Find(beat.ObjectKey, ct);
        if (stored is null || stored.SizeBytes != beat.SizeBytes
                           || !string.Equals(stored.ContentType, beat.ContentType, StringComparison.OrdinalIgnoreCase)
                           || !TrackRules.LooksLikeAudio(await storage.ReadStart(beat.ObjectKey, 16, ct)))
        {
            await beats.Delete(groupId, beatId, ct);
            await storage.TryDeletePrefix(beat.ObjectKey);
            return Result.Failures([TrackErrors.UploadMissing()]);
        }

        await beats.Complete(beatId, stored.SizeBytes, durationSeconds, peaks!, ct);
        return Result.Success;
    }

    public async Task<Result> UpdateBeat(Guid groupId, Guid beatId, string title, int? bpm, string? key,
        CancellationToken ct)
    {
        key = string.IsNullOrWhiteSpace(key) ? null : key.Trim();
        if (BeatRules.CheckDetails(title, bpm, key) is { } error) return Result.Failures([error]);
        return await beats.Update(groupId, beatId, title.Trim(), bpm, key, ct)
            ? Result.Success
            : Result.Failures([BeatErrors.NotFound(beatId)]);
    }

    public async Task<Result> Take(Guid groupId, Guid beatId, Guid userId, CancellationToken ct)
    {
        if (await beats.Take(groupId, beatId, userId, ct)) return Result.Success;
        var beat = await beats.GetFile(groupId, beatId, ct);
        if (beat is not { Ready: true }) return Result.Failures([BeatErrors.NotFound(beatId)]);
        // Taking it again is a no-op, so a double tap does not show an error.
        return beat.TakenBy == userId ? Result.Success : Result.Failures([BeatErrors.AlreadyTaken()]);
    }

    public async Task<Result> Free(Guid groupId, Guid beatId, Guid userId, CancellationToken ct)
    {
        var beat = await beats.GetFile(groupId, beatId, ct);
        if (beat is not { Ready: true }) return Result.Failures([BeatErrors.NotFound(beatId)]);
        if (beat.TakenBy is null) return Result.Success;
        // The author may free it too: the taker may have left the project or changed their mind silently.
        if (beat.TakenBy != userId && beat.UploadedBy != userId) return Result.Failures([BeatErrors.NotTaker()]);
        await beats.Free(beatId, ct);
        return Result.Success;
    }

    public async Task<Result> DeleteBeat(Guid groupId, Guid beatId, CancellationToken ct)
    {
        var beat = await beats.GetFile(groupId, beatId, ct);
        if (beat is null || !await beats.Delete(groupId, beatId, ct))
            return Result.Failures([BeatErrors.NotFound(beatId)]);
        await storage.TryDeletePrefix(beat.ObjectKey);
        return Result.Success;
    }

    public async Task<ResultT<PlaybackInfo>> GetPlayback(Guid groupId, Guid beatId, CancellationToken ct)
    {
        if (!storage.IsConfigured) return ResultT<PlaybackInfo>.Failures([TrackErrors.StorageNotConfigured()]);
        var beat = await beats.GetFile(groupId, beatId, ct);
        if (beat is not { Ready: true }) return ResultT<PlaybackInfo>.Failures([BeatErrors.NotFound(beatId)]);
        var play = await storage.GetDownloadUrl(beat.ObjectKey, null, PlayUrlLifetime);
        var download = await storage.GetDownloadUrl(beat.ObjectKey, beat.FileName, PlayUrlLifetime);
        return ResultT<PlaybackInfo>.Success(new PlaybackInfo(play, download, beat.DurationSeconds, beat.Peaks ?? []));
    }

    /// <summary>
    /// Posts the beat to the site-wide feed. The file is copied, not shared: the post and the beat can then be
    /// deleted independently, each with its own storage prefix.
    /// </summary>
    public async Task<ResultT<Guid>> ShareToFeed(Guid groupId, Guid beatId, string? text, Guid userId,
        CancellationToken ct)
    {
        if (!storage.IsConfigured) return ResultT<Guid>.Failures([TrackErrors.StorageNotConfigured()]);
        if ((text?.Trim().Length ?? 0) > FeedRules.MAX_TEXT_LENGTH)
            return ResultT<Guid>.Failures([FeedErrors.InvalidText(FeedRules.MAX_TEXT_LENGTH)]);
        var beat = await beats.GetFile(groupId, beatId, ct);
        if (beat is not { Ready: true }) return ResultT<Guid>.Failures([BeatErrors.NotFound(beatId)]);

        var postId = Guid.NewGuid();
        var mediaId = Guid.NewGuid();
        var key = StorageKeys.Media(postId, mediaId, FeedRules.ExtensionFor(MediaKind.Audio, beat.ContentType)!);
        await storage.Copy(beat.ObjectKey, key, ct);
        var media = new FeedMediaFile(mediaId, MediaKind.Audio, key, beat.ContentType, beat.SizeBytes, 0, 0,
            beat.DurationSeconds, BeatRules.FeedPeaks(beat.Peaks ?? []), beat.FileName);
        await feed.CreatePost(postId, userId, text?.Trim() ?? "", [media], publish: true, ct);
        return ResultT<Guid>.Success(postId);
    }
}
