using music_time_manager.Core.Models;

namespace music_time_manager.Persistence.Entities;

public class TaskHandoffEntity
{
    public Guid Id { get; set; }
    public Guid TaskId { get; set; }
    public TaskEntity Task { get; set; } = null!;
    public HandoffKind Kind { get; set; }
    public HandoffState State { get; set; }
    public Guid FromUserId { get; set; }
    /// <summary>Target of an offer; for a drop, who took it.</summary>
    public Guid? ToUserId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? ResolvedAt { get; set; }
}
