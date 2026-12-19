using music_time_manager.Core.Models;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Core.Interfaces;

public interface ITaskHandoffRepository
{
    /// <summary>A handoff of a task in this group, as the viewer sees it; null when there is none.</summary>
    Task<TaskHandoffRow?> Get(Guid groupId, Guid handoffId, Guid viewerId, CancellationToken ct);
    /// <summary>The task's handoff history, oldest first.</summary>
    Task<List<TaskHandoffRow>> GetForTask(Guid taskId, Guid viewerId, CancellationToken ct);
    /// <summary>Handoffs addressed to the user or answering theirs, newest first.</summary>
    Task<List<TaskHandoffRow>> GetInbox(Guid userId, DateTime since, int count, CancellationToken ct);
    /// <summary>
    /// What other members did since the user joined each project: new releases and tracks, marks on the user's
    /// tracks, messages under the user's beats. Newest first.
    /// </summary>
    Task<List<ActivityRow>> GetActivity(Guid userId, DateTime since, int count, CancellationToken ct);
    Task<bool> HasOpenOffer(Guid taskId, Guid fromUserId, CancellationToken ct);

    Task AddOffer(Guid handoffId, Guid taskId, Guid fromUserId, Guid toUserId, CancellationToken ct);
    /// <summary>In one transaction: takes the user off the task, cancels their open offers on it, records the drop.</summary>
    Task AddDrop(Guid handoffId, Guid taskId, Guid userId, CancellationToken ct);
    /// <summary>
    /// Moves an open handoff to the given state and, in the same transaction, puts assignTo on the task and takes
    /// unassign off it. False when it was no longer open: someone answered first.
    /// </summary>
    Task<bool> Resolve(Guid handoffId, HandoffState state, Guid? assignTo, Guid? unassign, CancellationToken ct);

    Task<DateTime?> GetSeenAt(Guid userId, CancellationToken ct);
    Task SetSeenAt(Guid userId, DateTime at, CancellationToken ct);
}
