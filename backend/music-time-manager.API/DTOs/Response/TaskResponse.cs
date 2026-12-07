using music_time_manager.Core.Models;
using CoreStatus = music_time_manager.Core.Models.Status;
namespace music_time_manager.API.DTOs;

public record TaskResponse(
    Guid Id,
    string Title,
    string? Description,
    DateTime DueDate,
    DateTime CreatedAt,
    CoreStatus Status,
    bool IsOverdue,
    Guid CreatedBy,
    Guid? RecreatedFromTaskId,
    IReadOnlyList<UserResponseWithId> Assignees,
    IReadOnlyList<SubtaskResponse> Subtasks,
    // Set only where tasks of several groups are mixed (my tasks, calendar).
    Guid? GroupId = null,
    string? GroupName = null,
    int? DurationMinutes = null,
    // Set when the task is a step of a release: the UI links to the release screen.
    Guid? ReleaseId = null,
    string? ReleaseTitle = null,
    string? RecreatedFromTitle = null,
    int[]? ReminderMinutes = null,
    // Who the task is being handed to while that offer waits for an answer (lists only).
    UserResponseWithId? HandoffTo = null
    )
{
    public static TaskResponse From(TaskWithAssignees item, Guid? groupId = null, string? groupName = null)
    {
        var t = item.Task;
        var isOverdue = t.IsOverdue;
        return new TaskResponse(t.Id, t.Title, t.Description, t.DueDate, t.CreatedAt, t.Status, isOverdue,
            t.CreatedBy, t.RecreatedFromTaskId,
            item.Assignees.Select(a => new UserResponseWithId(a.UserId, a.UserName ?? string.Empty)).ToList(),
            t.SubTasks.Select(st => new SubtaskResponse(st.Id, st.Title, st.Status, isOverdue && st.Status != CoreStatus.Done, t.Id)).ToList(),
            groupId, groupName, t.DurationMinutes, item.ReleaseId, item.ReleaseTitle, t.RecreatedFromTitle,
            t.ReminderMinutes,
            item.HandoffTo is { } h ? new UserResponseWithId(h.UserId, h.UserName ?? string.Empty) : null);
    }
}