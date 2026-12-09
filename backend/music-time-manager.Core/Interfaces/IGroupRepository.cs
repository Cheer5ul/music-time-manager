using music_time_manager.Core.Models;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Core.Interfaces;

public interface IGroupRepository
{
    Task<List<GroupSummary>> GetForUser(Guid userId, CancellationToken ct);
    /// <summary>Null when the group does not exist or the user is not in it.</summary>
    Task<GroupSummary?> GetForMember(Guid groupId, Guid userId, CancellationToken ct);
    Task<GroupRole?> GetRole(Guid groupId, Guid userId, CancellationToken ct);
    Task Create(Group group, CancellationToken ct);
    Task<Guid?> GetPersonalId(Guid userId, CancellationToken ct);
    /// <summary>Creates the user's personal list unless it exists; returns its id either way.</summary>
    Task<Guid> EnsurePersonal(Guid userId, CancellationToken ct);
    Task Rename(Guid groupId, string name, CancellationToken ct);
    /// <returns>The new avatar version.</returns>
    Task<long> SetAvatar(Guid groupId, byte[] data, string contentType, CancellationToken ct);
    Task RemoveAvatar(Guid groupId, CancellationToken ct);
    Task<(byte[] Data, string ContentType)?> GetAvatar(Guid groupId, CancellationToken ct);
    /// <summary>Removes the group with its members, invites and all its tasks.</summary>
    Task Delete(Guid groupId, CancellationToken ct);

    Task<List<GroupMember>> GetMembers(Guid groupId, CancellationToken ct);
    Task<int> CountOwners(Guid groupId, CancellationToken ct);
    Task AddMember(Guid groupId, Guid userId, GroupRole role, CancellationToken ct);
    Task RemoveMember(Guid groupId, Guid userId, CancellationToken ct);

    Task<List<InviteCode>> GetActiveInvites(Guid groupId, DateTime now, CancellationToken ct);
    Task<InviteCode?> GetInviteByCode(string code, CancellationToken ct);
    Task CreateInvite(InviteCode invite, CancellationToken ct);
    /// <summary>False when the invite is not in this group or already revoked.</summary>
    Task<bool> RevokeInvite(Guid groupId, Guid inviteId, DateTime now, CancellationToken ct);
    /// <summary>Atomically takes one use. False if the code became unusable meanwhile.</summary>
    Task<bool> TryConsumeInvite(Guid inviteId, DateTime now, CancellationToken ct);
}
