using music_time_manager.Core.Models;

namespace music_time_manager.Persistence.Entities;

public class GroupEntity
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public Guid CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; }
    public bool IsPersonal { get; set; }
    /// <summary>Changes on every upload, so avatar URLs can be cached forever. Null: no avatar.</summary>
    public long? AvatarVersion { get; set; }
    public ICollection<GroupMemberEntity> Members { get; set; } = new List<GroupMemberEntity>();
}

/// <summary>Project picture bytes, apart from Groups so group queries stay light.</summary>
public class GroupAvatarEntity
{
    public Guid GroupId { get; set; }
    public byte[] Data { get; set; } = [];
    public string ContentType { get; set; } = string.Empty;
}

public class GroupMemberEntity
{
    public Guid GroupId { get; set; }
    public GroupEntity Group { get; set; } = null!;
    public Guid UserId { get; set; }
    public UserEntity User { get; set; } = null!;
    public GroupRole Role { get; set; }
    public DateTime JoinedAt { get; set; }
}

public class InviteCodeEntity
{
    public Guid Id { get; set; }
    public Guid GroupId { get; set; }
    public GroupEntity Group { get; set; } = null!;
    public string Code { get; set; } = string.Empty;
    public Guid CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public int? MaxUses { get; set; }
    public int UsedCount { get; set; }
    public DateTime? RevokedAt { get; set; }
}
