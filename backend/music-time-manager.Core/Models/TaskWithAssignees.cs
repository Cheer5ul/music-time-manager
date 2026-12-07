namespace music_time_manager.Core.Models;

/// <summary>A task with its subtasks and assignees, as list views show it.</summary>
/// <remarks>ReleaseId/ReleaseTitle are set when the task is a step of a release.
/// HandoffTo is who the task is being handed to while that offer waits for an answer.</remarks>
public record TaskWithAssignees(Task Task, IReadOnlyList<TaskAssignee> Assignees,
    Guid? ReleaseId = null, string? ReleaseTitle = null, TaskAssignee? HandoffTo = null);
