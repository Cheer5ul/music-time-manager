using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Core.Errors;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Core.Result;

namespace music_time_manager.Application.Services;

public interface IReleaseService
{
    Task<List<ReleaseSummary>> GetForGroup(Guid groupId, CancellationToken ct);
    Task<ResultT<ReleaseDetails>> Get(Guid groupId, Guid releaseId, CancellationToken ct);
    Task<ResultT<Guid>> Create(Guid groupId, string title, DateTime releaseDate, IReadOnlyList<NewReleaseStep> steps,
        Guid createdBy, CancellationToken ct);
    Task<Result> Update(Guid groupId, Guid releaseId, string? title, DateTime? releaseDate, CancellationToken ct);
    Task<Result> Delete(Guid groupId, Guid releaseId, CancellationToken ct);
    Task<ResultT<Guid>> AddStep(Guid groupId, Guid releaseId, string title, DateTime dueDate, Guid createdBy,
        CancellationToken ct);
    Task<Result> UpdateStep(Guid groupId, Guid releaseId, Guid stepId, string? title, DateTime? dueDate, bool? done,
        CancellationToken ct);
    Task<Result> DeleteStep(Guid groupId, Guid releaseId, Guid stepId, CancellationToken ct);
    Task<Result> ReorderSteps(Guid groupId, Guid releaseId, IReadOnlyList<Guid> stepIds, CancellationToken ct);
}

/// <remarks>
/// Steps are tasks, but release screens edit them here: a step may be dated in the past
/// (work already done before the release was planned), which the plain task endpoints refuse.
/// </remarks>
public class ReleaseService(IReleaseRepository releases, IAudioStorage storage, IGroupRepository groups,
    ITelegramNotificationSender telegram) : IReleaseService
{
    public Task<List<ReleaseSummary>> GetForGroup(Guid groupId, CancellationToken ct) =>
        releases.GetForGroup(groupId, ct);

    public async Task<ResultT<ReleaseDetails>> Get(Guid groupId, Guid releaseId, CancellationToken ct) =>
        await releases.Get(groupId, releaseId, ct) is { } release
            ? ResultT<ReleaseDetails>.Success(release)
            : ResultT<ReleaseDetails>.Failures([ReleaseErrors.NotFound(releaseId)]);

    public async Task<ResultT<Guid>> Create(Guid groupId, string title, DateTime releaseDate,
        IReadOnlyList<NewReleaseStep> steps, Guid createdBy, CancellationToken ct)
    {
        var errors = new[] { ReleaseRules.CheckTitle(title), ReleaseRules.CheckDate(releaseDate) }
            .Concat(steps.Select(s => ReleaseRules.CheckStep(s.Title, s.DueDate)))
            .OfType<Error>().Distinct().ToList();
        if (steps.Count > ReleaseRules.MAX_STEPS) errors.Add(ReleaseErrors.TooManySteps(ReleaseRules.MAX_STEPS));
        if (errors.Count > 0) return ResultT<Guid>.Failures(errors);

        var id = Guid.NewGuid();
        await releases.Create(groupId, id, title.Trim(), releaseDate, createdBy,
            steps.Select(s => s with { Title = s.Title.Trim() }).ToList(), ct);

        var name = BotText.Clip(title);
        await telegram.NotifyProjectAsync(groups, groupId, createdBy, actor => new BotText(
            $"💿 {actor} создал релиз «{name}» (выход {releaseDate:dd.MM.yyyy}).",
            $"💿 {actor} created the release “{name}” (out {releaseDate:yyyy-MM-dd})."), null, ct);
        return ResultT<Guid>.Success(id);
    }

    public async Task<Result> Update(Guid groupId, Guid releaseId, string? title, DateTime? releaseDate,
        CancellationToken ct)
    {
        var error = (title is null ? null : ReleaseRules.CheckTitle(title))
                    ?? (releaseDate is null ? null : ReleaseRules.CheckDate(releaseDate.Value));
        if (error is not null) return Result.Failures([error]);
        if (!await releases.Exists(groupId, releaseId, ct)) return Result.Failures([ReleaseErrors.NotFound(releaseId)]);

        await releases.Update(groupId, releaseId, title?.Trim(), releaseDate, ct);
        return Result.Success;
    }

    public async Task<Result> Delete(Guid groupId, Guid releaseId, CancellationToken ct)
    {
        if (!await releases.Exists(groupId, releaseId, ct)) return Result.Failures([ReleaseErrors.NotFound(releaseId)]);
        await releases.Delete(groupId, releaseId, ct);
        await storage.TryDeletePrefix(StorageKeys.Release(groupId, releaseId));
        return Result.Success;
    }

    public async Task<ResultT<Guid>> AddStep(Guid groupId, Guid releaseId, string title, DateTime dueDate,
        Guid createdBy, CancellationToken ct)
    {
        if (ReleaseRules.CheckStep(title, dueDate) is { } error) return ResultT<Guid>.Failures([error]);
        if (!await releases.Exists(groupId, releaseId, ct))
            return ResultT<Guid>.Failures([ReleaseErrors.NotFound(releaseId)]);
        if (await releases.CountSteps(groupId, releaseId, ct) >= ReleaseRules.MAX_STEPS)
            return ResultT<Guid>.Failures([ReleaseErrors.TooManySteps(ReleaseRules.MAX_STEPS)]);

        var id = Guid.NewGuid();
        await releases.AddStep(groupId, releaseId, id, new NewReleaseStep(title.Trim(), dueDate), createdBy, ct);
        return ResultT<Guid>.Success(id);
    }

    public async Task<Result> UpdateStep(Guid groupId, Guid releaseId, Guid stepId, string? title, DateTime? dueDate,
        bool? done, CancellationToken ct)
    {
        var error = (title is null ? null : ReleaseRules.CheckStep(title, dueDate ?? DateTime.UtcNow))
                    ?? (dueDate is null ? null : ReleaseRules.CheckDate(dueDate.Value));
        if (error is not null) return Result.Failures([error]);

        return await releases.UpdateStep(groupId, releaseId, stepId, title?.Trim(), dueDate, done, ct)
            ? Result.Success
            : Result.Failures([ReleaseErrors.StepNotFound(stepId)]);
    }

    public async Task<Result> DeleteStep(Guid groupId, Guid releaseId, Guid stepId, CancellationToken ct) =>
        await releases.DeleteStep(groupId, releaseId, stepId, ct)
            ? Result.Success
            : Result.Failures([ReleaseErrors.StepNotFound(stepId)]);

    public async Task<Result> ReorderSteps(Guid groupId, Guid releaseId, IReadOnlyList<Guid> stepIds,
        CancellationToken ct)
    {
        if (!await releases.Exists(groupId, releaseId, ct)) return Result.Failures([ReleaseErrors.NotFound(releaseId)]);
        return await releases.ReorderSteps(groupId, releaseId, stepIds, ct)
            ? Result.Success
            : Result.Failures([ReleaseErrors.InvalidOrder()]);
    }
}
