using music_time_manager.Core.Models;

namespace music_time_manager.Persistence.Entities;

public class TaskEntity
{
    public Guid Id { get; set; }
    public string Title { get; set; }
    public string? Description { get; set; }
    public DateTime DueDate { get; set; }
    public int? DurationMinutes { get; set; }
    public int[]? ReminderMinutes { get; set; }
    public DateTime CreatedAt { get; set; }
    public Status Status { get; set; }
    public Guid CreatedBy { get; set; }
    /// <summary>Null only for legacy tasks not yet moved into a group.</summary>
    public Guid? GroupId { get; set; }
    public GroupEntity? Group { get; set; }
    /// <summary>Set when the task is a step of a release; ReleasePosition orders the steps.</summary>
    public Guid? ReleaseId { get; set; }
    public ReleaseEntity? Release { get; set; }
    public int? ReleasePosition { get; set; }
    public Guid? RecreatedFromTaskId { get; set; }
    public TaskEntity? RecreatedFromTask { get; set; }
    /// <summary>Title of the replaced task, kept because the replaced task is deleted.</summary>
    public string? RecreatedFromTitle { get; set; }
    public ICollection<TaskEntity> RecreatedTasks { get; set; } = new List<TaskEntity>();
    public ICollection<SubtaskEntity> SubtaskEntities { get; set; } = new List<SubtaskEntity>();
    public ICollection<TaskAssigneeEntity> TaskAssignees { get; set; } = new List<TaskAssigneeEntity>();
}