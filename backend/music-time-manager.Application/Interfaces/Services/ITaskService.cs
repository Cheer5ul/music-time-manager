using music_time_manager.Core.Models;
using music_time_manager.Core.Result;
using Task = music_time_manager.Core.Models.Task;

namespace music_time_manager.Application.Services;

public interface ITaskService
{
    Task<ResultT<List<TaskWithAssignees>>> GetTasks(
        Guid groupId,
        Status? status,
        bool? isOverdue,
        Guid? assigneeId,
        Guid? createdBy,
        DateTime? dueBefore,
        DateTime? dueAfter,
        bool? hasAssignees,
        CancellationToken ct = default);
    Task<ResultT<(Task task, IReadOnlyList<TaskAssignee> assignees)>> GetTask(
        Guid groupId, Guid taskId, CancellationToken ct = default);
    Task<Result> CreateTask(Guid groupId, string title, DateTime dueDate,
        Guid createdBy, string? description, int? durationMinutes = null, int[]? reminderMinutes = null,
        CancellationToken ct = default);
    Task<Result> AssignUsersToTask(Guid groupId, Guid taskId, List<Guid> userIds, CancellationToken ct = default);
    Task<Result> UpdateStatus(Guid groupId, Guid taskId, Status status, CancellationToken ct = default);
    Task<Result> UpdateTaskTitle(
        Guid groupId, Guid id, string? title, CancellationToken ct = default);
    Task<Result> UpdateTaskDescription(
        Guid groupId, Guid id, string? description, CancellationToken ct = default);
    Task<Result> UpdateTaskDueDate(
        Guid groupId, Guid id, DateTime? dueDate, CancellationToken ct = default);
    Task<Result> UpdateTaskDuration(
        Guid groupId, Guid id, int? durationMinutes, CancellationToken ct = default);
    Task<Result> UpdateTaskReminders(
        Guid groupId, Guid id, int[] reminderMinutes, CancellationToken ct = default);

    Task<Result> RecreateTask(Guid groupId, Guid taskId,
        DateTime newDueDate,
        string? newTitle,
        string? newDescription,
        List<Guid>? newAssigneeIds,
        bool keepSubtasks = true,
        CancellationToken ct = default);
    Task<Result> Delete(Guid groupId, Guid taskId, CancellationToken ct = default);
}