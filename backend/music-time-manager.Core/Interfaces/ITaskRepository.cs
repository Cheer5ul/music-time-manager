using music_time_manager.Core.Models;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Persistence.Repositories;

/// <remarks>
/// Isolation: reads and existence checks take a groupId and never return another group's data.
/// Updates and deletes work by id and must only be called after a group-scoped existence check.
/// </remarks>
public interface ITaskRepository
{
    Task<List<TaskWithAssignees>> GetTasks(
        Guid groupId,
        Status? status,
        bool? isOverdue,
        Guid? assigneeId,
        Guid? createdBy,
        DateTime? dueBefore,
        DateTime? dueAfter,
        bool? hasAssignees,
        CancellationToken ct = default);
    /// <remarks>
    /// The method does not check the validity and existence of the Task with given id.
    /// </remarks>
    /// <summary>Tasks of every group the user is in; optionally only those assigned to them.</summary>
    Task<List<ProjectTask>> GetTasksForUser(Guid userId, bool assignedOnly, CancellationToken ct = default);
    Task<(Core.Models.Task task, IReadOnlyList<TaskAssignee> assignees)> GetTask(
        Guid groupId, Guid taskId, CancellationToken ct = default);
    Task<(List<Subtask> subtasks, Dictionary<Guid, DateTime> dateTimes)> GetSubTasks(
        Guid groupId,
        Status? status,
        bool? isOverdue,
        Guid? assigneeId,
        Guid? taskId,
        CancellationToken ct = default);
    Task CreateTask(Guid groupId, Core.Models.Task task, CancellationToken ct = default);
    Task CreateSubtask(Guid taskId, Subtask subtask, CancellationToken ct = default);
    Task ReplaceTaskAssignees(Guid taskId, List<TaskAssignee> assignees, CancellationToken ct = default);
    Task ReplaceSubtaskAssignees(Guid subtaskId, List<SubtaskAssignee> assignees, CancellationToken ct = default);
    Task UpdateTaskStatus(Guid taskId, Status status, CancellationToken ct = default);
    Task UpdateTaskTitle(Guid taskId, string title, CancellationToken ct = default);
    Task UpdateTaskDescription(Guid taskId, string description, CancellationToken ct = default);
    Task UpdateTaskDueDate(Guid taskId, DateTime dueDate, CancellationToken ct = default);
    Task UpdateTaskDuration(Guid taskId, int? durationMinutes, CancellationToken ct = default);
    Task UpdateTaskReminders(Guid taskId, int[] reminderMinutes, CancellationToken ct = default);
    Task UpdateSubtaskTitle(Guid subtaskId, string title, CancellationToken ct = default);
    Task UpdateSubtaskStatus(Guid subtaskId, Status status, CancellationToken ct = default);
    /// <summary>Adds the task, moves the original's subtasks to it when asked, deletes the original.</summary>
    Task RecreateTask(Guid groupId, Core.Models.Task task,
        List<Guid> assigneeIds,
        bool keepSubtasks,
        CancellationToken ct = default);
    Task<bool> DoesTaskExist(Guid groupId, Guid taskId, CancellationToken ct = default);
    Task<bool> DoesSubtaskExist(Guid groupId, Guid subtaskId, CancellationToken ct = default);
    Task DeleteTask(Guid taskId, CancellationToken ct = default);
    Task DeleteSubtask(Guid subtaskId, CancellationToken ct = default);
}