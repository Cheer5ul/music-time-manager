using music_time_manager.Core.Errors;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Core.Result;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Application.Services;

public interface ILearningService
{
    Task<LearningCatalog> Get(Guid userId, CancellationToken ct);
    Task<ResultT<Guid>> AddSection(Guid actorId, string? title, CancellationToken ct);
    Task<ResultT<Guid>> AddStep(Guid actorId, Guid sectionId, string? title, string? description, CancellationToken ct);
    Task<ResultT<Guid>> AddVideo(Guid actorId, Guid stepId, string? title, string? url, string? backupUrl,
        CancellationToken ct);
    Task<Result> UpdateSection(Guid actorId, Guid id, string? title, CancellationToken ct);
    Task<Result> UpdateStep(Guid actorId, Guid id, string? title, string? description, CancellationToken ct);
    Task<Result> UpdateVideo(Guid actorId, Guid id, string? title, string? url, string? backupUrl, CancellationToken ct);
    Task<ResultT<long>> SetSectionAvatar(Guid actorId, Guid id, byte[] data, CancellationToken ct);
    Task<Result> RemoveSectionAvatar(Guid actorId, Guid id, CancellationToken ct);
    Task<Result> Delete(Guid actorId, LearningLevel level, Guid id, CancellationToken ct);
    Task<Result> Reorder(Guid actorId, LearningLevel level, Guid? parentId, IReadOnlyList<Guid> ids, CancellationToken ct);
    Task<List<Guid>> GetEditors(CancellationToken ct);
    Task<Result> SetEditor(Guid userId, bool canEdit, CancellationToken ct);
}

/// <remarks>Reading is open to every approved user; every change first checks that the actor may edit.</remarks>
public class LearningService(ILearningRepository learning) : ILearningService
{
    public async Task<LearningCatalog> Get(Guid userId, CancellationToken ct) =>
        new(await learning.CanEdit(userId, ct), await learning.GetAll(ct));

    public Task<ResultT<Guid>> AddSection(Guid actorId, string? title, CancellationToken ct) =>
        Add(actorId, LearningLevel.Section, null, LearningRules.MAX_SECTIONS, [LearningRules.CheckTitle(title)],
            id => learning.AddSection(id, title!.Trim(), ct), ct);

    public Task<ResultT<Guid>> AddStep(Guid actorId, Guid sectionId, string? title, string? description,
        CancellationToken ct) =>
        Add(actorId, LearningLevel.Step, sectionId, LearningRules.MAX_STEPS,
            [LearningRules.CheckTitle(title), LearningRules.CheckDescription(description)],
            id => learning.AddStep(sectionId, id, title!.Trim(), LearningRules.Clean(description), ct), ct);

    public Task<ResultT<Guid>> AddVideo(Guid actorId, Guid stepId, string? title, string? url, string? backupUrl,
        CancellationToken ct) =>
        Add(actorId, LearningLevel.Video, stepId, LearningRules.MAX_VIDEOS,
            [LearningRules.CheckTitle(title), LearningRules.CheckUrl(url), LearningRules.CheckBackupUrl(backupUrl)],
            id => learning.AddVideo(stepId, id, title!.Trim(), url!.Trim(), LearningRules.Clean(backupUrl), ct), ct);

    public Task<Result> UpdateSection(Guid actorId, Guid id, string? title, CancellationToken ct) =>
        Change(actorId, id, [LearningRules.CheckTitle(title)],
            () => learning.UpdateSection(id, title!.Trim(), ct), ct);

    public Task<Result> UpdateStep(Guid actorId, Guid id, string? title, string? description, CancellationToken ct) =>
        Change(actorId, id, [LearningRules.CheckTitle(title), LearningRules.CheckDescription(description)],
            () => learning.UpdateStep(id, title!.Trim(), LearningRules.Clean(description), ct), ct);

    public Task<Result> UpdateVideo(Guid actorId, Guid id, string? title, string? url, string? backupUrl,
        CancellationToken ct) =>
        Change(actorId, id,
            [LearningRules.CheckTitle(title), LearningRules.CheckUrl(url), LearningRules.CheckBackupUrl(backupUrl)],
            () => learning.UpdateVideo(id, title!.Trim(), url!.Trim(), LearningRules.Clean(backupUrl), ct), ct);

    public async Task<ResultT<long>> SetSectionAvatar(Guid actorId, Guid id, byte[] data, CancellationToken ct)
    {
        if (!await learning.CanEdit(actorId, ct)) return ResultT<long>.Failures([LearningErrors.CannotEdit()]);
        // Same rule as user and project pictures: trust magic bytes, never the client's content type.
        var contentType = data.Length is > 0 and <= User.MAX_AVATAR_BYTES ? User.DetectImageType(data) : null;
        if (contentType is null) return ResultT<long>.Failures([Core.Errors.User.UserErrors.InvalidAvatar()]);
        return await learning.SetSectionAvatar(id, data, contentType, ct) is { } version
            ? ResultT<long>.Success(version)
            : ResultT<long>.Failures([LearningErrors.NotFound(id)]);
    }

    public Task<Result> RemoveSectionAvatar(Guid actorId, Guid id, CancellationToken ct) =>
        Change(actorId, id, [], () => learning.RemoveSectionAvatar(id, ct), ct);

    public Task<Result> Delete(Guid actorId, LearningLevel level, Guid id, CancellationToken ct) =>
        Change(actorId, id, [], () => learning.Delete(level, id, ct), ct);

    public async Task<Result> Reorder(Guid actorId, LearningLevel level, Guid? parentId, IReadOnlyList<Guid> ids,
        CancellationToken ct)
    {
        if (!await learning.CanEdit(actorId, ct)) return Result.Failures([LearningErrors.CannotEdit()]);
        if (await learning.CountChildren(level, parentId, ct) is null)
            return Result.Failures([LearningErrors.NotFound(parentId ?? Guid.Empty)]);
        return await learning.Reorder(level, parentId, ids, ct)
            ? Result.Success
            : Result.Failures([LearningErrors.InvalidOrder()]);
    }

    public Task<List<Guid>> GetEditors(CancellationToken ct) => learning.GetEditors(ct);

    public async Task<Result> SetEditor(Guid userId, bool canEdit, CancellationToken ct) =>
        await learning.SetEditor(userId, canEdit, ct)
            ? Result.Success
            : Result.Failures([LearningErrors.UserNotFound(userId)]);

    private async Task<ResultT<Guid>> Add(Guid actorId, LearningLevel level, Guid? parentId, int max,
        Error?[] checks, Func<Guid, Task> add, CancellationToken ct)
    {
        if (!await learning.CanEdit(actorId, ct)) return ResultT<Guid>.Failures([LearningErrors.CannotEdit()]);
        var errors = checks.OfType<Error>().Distinct().ToList();
        if (errors.Count > 0) return ResultT<Guid>.Failures(errors);

        var count = await learning.CountChildren(level, parentId, ct);
        if (count is null) return ResultT<Guid>.Failures([LearningErrors.NotFound(parentId ?? Guid.Empty)]);
        if (count >= max) return ResultT<Guid>.Failures([LearningErrors.TooMany(max)]);

        var id = Guid.NewGuid();
        await add(id);
        return ResultT<Guid>.Success(id);
    }

    private async Task<Result> Change(Guid actorId, Guid id, Error?[] checks, Func<Task<bool>> change,
        CancellationToken ct)
    {
        if (!await learning.CanEdit(actorId, ct)) return Result.Failures([LearningErrors.CannotEdit()]);
        var errors = checks.OfType<Error>().Distinct().ToList();
        if (errors.Count > 0) return Result.Failures(errors);
        return await change() ? Result.Success : Result.Failures([LearningErrors.NotFound(id)]);
    }
}
