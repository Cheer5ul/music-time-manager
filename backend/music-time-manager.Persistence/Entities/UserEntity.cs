using music_time_manager.Core.Models;

namespace music_time_manager.Persistence.Entities;

public class UserEntity
{
    public Guid Id { get; set; }
    public string UserName  { get; set; }
    public string PasswordHash {get; set;}
    public string? Email { get; set; }
    public DateTime? ConsentedAt { get; set; }
    public string? ConsentVersion { get; set; }
    public UserStatus Status { get; set; }
    public bool IsSiteAdmin { get; set; }
    public DateTime CreatedAt { get; set; }
    public long? AvatarVersion { get; set; }
    public DateTime? OnboardingDoneAt { get; set; }
    /// <summary>When the user last opened the notifications; newer ones count as unread.</summary>
    public DateTime? NotificationsSeenAt { get; set; }
    public ICollection<TaskAssigneeEntity> TaskAssignees { get; set; } = new List<TaskAssigneeEntity>();
    public ICollection<SubtaskAssigneeEntity> SubtaskAssignees { get; set; } = new List<SubtaskAssigneeEntity>();
}