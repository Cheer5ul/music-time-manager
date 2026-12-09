using music_time_manager.Core.Models;

namespace music_time_manager.API.DTOs;

public record GroupNameRequest(string Name);

public record CreateInviteRequest(int? ExpiresInDays, int? MaxUses);

public record JoinGroupRequest(string Code);

public record GroupResponse(Guid Id, string Name, GroupRole Role, int MemberCount, DateTime CreatedAt, long? AvatarVersion);

public record GroupMemberResponse(Guid UserId, string Username, GroupRole Role, DateTime JoinedAt, long? AvatarVersion);

public record InviteResponse(Guid Id, string Code, DateTime CreatedAt, DateTime ExpiresAt, int? MaxUses, int UsedCount);
