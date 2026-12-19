using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Core.Errors;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Core.Result;
using music_time_manager.Persistence.Repositories;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Application.Services;

/// <summary>Items: task handoffs. Activity: releases, tracks and comments by others. Unread counts both.</summary>
public record Notifications(List<TaskHandoffRow> Items, List<ActivityRow> Activity, int Unread);

public interface ITaskHandoffService
{
    /// <summary>The caller cannot do the task: takes them off it and lets the other members take it.</summary>
    Task<Result> Drop(Guid groupId, Guid taskId, Guid userId, CancellationToken ct);
    /// <summary>Hands the task to one member; the caller stays on it until they accept.</summary>
    Task<Result> Offer(Guid groupId, Guid taskId, Guid fromUserId, Guid toUserId, CancellationToken ct);
    Task<Result> Answer(Guid groupId, Guid handoffId, Guid userId, bool accept, CancellationToken ct);
    Task<Result> Cancel(Guid groupId, Guid handoffId, Guid userId, CancellationToken ct);
    Task<Result> Take(Guid groupId, Guid handoffId, Guid userId, CancellationToken ct);
    Task<ResultT<List<TaskHandoffRow>>> GetHistory(Guid groupId, Guid taskId, Guid viewerId, CancellationToken ct);
    Task<Notifications> GetNotifications(Guid userId, CancellationToken ct);
    Task MarkSeen(Guid userId, CancellationToken ct);
}

public class TaskHandoffService(
    ITaskHandoffRepository handoffs,
    ITaskRepository tasks,
    IGroupRepository groups,
    ITelegramNotificationSender telegram) : ITaskHandoffService
{
    private const int INBOX_SIZE = 50;
    private static readonly TimeSpan InboxAge = TimeSpan.FromDays(30);

    private async Task<ResultT<(Core.Models.Task Task, List<Guid> Assignees, List<GroupMember> Members)>> LoadForAssignee(
        Guid groupId, Guid taskId, Guid userId, CancellationToken ct)
    {
        if (!await tasks.DoesTaskExist(groupId, taskId, ct))
            return ResultT<(Core.Models.Task, List<Guid>, List<GroupMember>)>.Failures([TaskErrors.DoesNotExist(taskId)]);
        var (task, assignees) = await tasks.GetTask(groupId, taskId, ct);
        var ids = assignees.Select(a => a.UserId).ToList();
        if (task.Status == Status.Done)
            return ResultT<(Core.Models.Task, List<Guid>, List<GroupMember>)>.Failures([HandoffErrors.TaskDone()]);
        if (!ids.Contains(userId))
            return ResultT<(Core.Models.Task, List<Guid>, List<GroupMember>)>.Failures([HandoffErrors.NotAssignee()]);
        return ResultT<(Core.Models.Task, List<Guid>, List<GroupMember>)>.Success(
            (task, ids, await groups.GetMembers(groupId, ct)));
    }

    /// <summary>Null for a personal project: there the project line would say nothing.</summary>
    private async Task<string?> ProjectName(Guid groupId, Guid memberId, CancellationToken ct) =>
        await groups.GetForMember(groupId, memberId, ct) is { IsPersonal: false } g ? g.Name : null;

    public async Task<Result> Drop(Guid groupId, Guid taskId, Guid userId, CancellationToken ct)
    {
        var loaded = await LoadForAssignee(groupId, taskId, userId, ct);
        if (loaded.IsFailure) return Result.Failures(loaded.Errors);
        var (task, _, members) = loaded.Value;
        var others = members.Where(m => m.UserId != userId).ToList();
        if (others.Count == 0) return Result.Failures([HandoffErrors.NoOneElse()]);

        await handoffs.AddDrop(Guid.NewGuid(), taskId, userId, ct);
        var me = NameOf(members, userId);
        var title = BotText.Clip(task.Title);
        await telegram.NotifyUsersAsync(others.Select(m => m.UserId),
            new BotText(
                $"{me} сообщил, что не может выполнить задание «{title}». Теперь вы можете взяться за него в TrackFlow.",
                $"{me} can't do the task “{title}”. You can take it over in TrackFlow.")
                .InProject(await ProjectName(groupId, userId, ct)), ct);
        return Result.Success;
    }

    public async Task<Result> Offer(Guid groupId, Guid taskId, Guid fromUserId, Guid toUserId, CancellationToken ct)
    {
        var loaded = await LoadForAssignee(groupId, taskId, fromUserId, ct);
        if (loaded.IsFailure) return Result.Failures(loaded.Errors);
        var (task, assignees, members) = loaded.Value;
        if (toUserId == fromUserId || assignees.Contains(toUserId) || members.All(m => m.UserId != toUserId))
            return Result.Failures([HandoffErrors.InvalidTarget()]);
        if (await handoffs.HasOpenOffer(taskId, fromUserId, ct)) return Result.Failures([HandoffErrors.AlreadyOffered()]);

        await handoffs.AddOffer(Guid.NewGuid(), taskId, fromUserId, toUserId, ct);
        var title = BotText.Clip(task.Title);
        await telegram.NotifyUsersAsync([toUserId],
            new BotText(
                $"{NameOf(members, fromUserId)} передал вам задание «{title}». Принять или отклонить можно в TrackFlow.",
                $"{NameOf(members, fromUserId)} handed you the task “{title}”. Accept or decline it in TrackFlow.")
                .InProject(await ProjectName(groupId, fromUserId, ct)), ct);
        return Result.Success;
    }

    public async Task<Result> Answer(Guid groupId, Guid handoffId, Guid userId, bool accept, CancellationToken ct)
    {
        var h = await handoffs.Get(groupId, handoffId, userId, ct);
        if (h is not { Kind: HandoffKind.Offer } || h.ToUserId != userId) return Result.Failures([HandoffErrors.NotFound(handoffId)]);
        if (h.State != HandoffState.Open) return Result.Failures([HandoffErrors.Stale()]);

        if (accept)
        {
            // The offer stands only while its author is still on the unfinished task and the target still in the project.
            var (task, assignees) = await tasks.GetTask(groupId, h.TaskId, ct);
            var members = await groups.GetMembers(groupId, ct);
            if (task.Status == Status.Done || assignees.All(a => a.UserId != h.FromUserId)
                                           || members.All(m => m.UserId != userId))
            {
                await handoffs.Resolve(handoffId, HandoffState.Cancelled, null, null, ct);
                return Result.Failures([HandoffErrors.Stale()]);
            }
        }

        if (!await handoffs.Resolve(handoffId, accept ? HandoffState.Accepted : HandoffState.Declined,
                accept ? userId : null, accept ? h.FromUserId : null, ct))
            return Result.Failures([HandoffErrors.Stale()]);

        var title = BotText.Clip(h.TaskTitle);
        await telegram.NotifyUsersAsync([h.FromUserId],
            new BotText(
                $"{h.ToName} {(accept ? "принял" : "отклонил")} задание «{title}».",
                $"{h.ToName} {(accept ? "accepted" : "declined")} the task “{title}”.").InProject(h.GroupName), ct);
        return Result.Success;
    }

    public async Task<Result> Cancel(Guid groupId, Guid handoffId, Guid userId, CancellationToken ct)
    {
        var h = await handoffs.Get(groupId, handoffId, userId, ct);
        if (h is not { Kind: HandoffKind.Offer } || h.FromUserId != userId) return Result.Failures([HandoffErrors.NotFound(handoffId)]);
        return await handoffs.Resolve(handoffId, HandoffState.Cancelled, null, null, ct)
            ? Result.Success
            : Result.Failures([HandoffErrors.Stale()]);
    }

    public async Task<Result> Take(Guid groupId, Guid handoffId, Guid userId, CancellationToken ct)
    {
        var h = await handoffs.Get(groupId, handoffId, userId, ct);
        if (h is not { Kind: HandoffKind.Drop } || h.FromUserId == userId) return Result.Failures([HandoffErrors.NotFound(handoffId)]);
        if (!h.CanRespond || !await handoffs.Resolve(handoffId, HandoffState.Accepted, userId, null, ct))
            return Result.Failures([HandoffErrors.Stale()]);

        var members = await groups.GetMembers(groupId, ct);
        var taker = NameOf(members, userId);
        var title = BotText.Clip(h.TaskTitle);
        await telegram.NotifyUsersAsync([h.FromUserId], new BotText(
            $"{taker} взялся за задание «{title}».",
            $"{taker} took over the task “{title}”.").InProject(h.GroupName), ct);
        return Result.Success;
    }

    public async Task<ResultT<List<TaskHandoffRow>>> GetHistory(Guid groupId, Guid taskId, Guid viewerId, CancellationToken ct) =>
        await tasks.DoesTaskExist(groupId, taskId, ct)
            ? ResultT<List<TaskHandoffRow>>.Success(await handoffs.GetForTask(taskId, viewerId, ct))
            : ResultT<List<TaskHandoffRow>>.Failures([TaskErrors.DoesNotExist(taskId)]);

    public async Task<Notifications> GetNotifications(Guid userId, CancellationToken ct)
    {
        var since = DateTime.UtcNow - InboxAge;
        var items = await handoffs.GetInbox(userId, since, INBOX_SIZE, ct);
        var activity = await handoffs.GetActivity(userId, since, INBOX_SIZE, ct);
        var seenAt = await handoffs.GetSeenAt(userId, ct) ?? DateTime.MinValue;
        // The user's own answers are not news to them.
        var unread = items.Count(h => (h.ResolvedAt ?? h.CreatedAt) > seenAt
                                      && (h.State is HandoffState.Open or HandoffState.Cancelled ? h.FromUserId : h.ToUserId) != userId)
                     + activity.Count(a => a.CreatedAt > seenAt);
        return new Notifications(items, activity, unread);
    }

    public Task MarkSeen(Guid userId, CancellationToken ct) => handoffs.SetSeenAt(userId, DateTime.UtcNow, ct);

    private static string NameOf(List<GroupMember> members, Guid userId) =>
        members.FirstOrDefault(m => m.UserId == userId)?.Username ?? "";
}
