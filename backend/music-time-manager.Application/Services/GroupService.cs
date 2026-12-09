using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Core.Errors;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Core.Result;

namespace music_time_manager.Application.Services;

public interface IGroupService
{
    Task<ResultT<List<GroupSummary>>> GetMine(Guid userId, CancellationToken ct = default);
    Task<ResultT<GroupSummary>> Get(Guid groupId, Guid actorId, CancellationToken ct = default);
    Task<ResultT<GroupSummary>> Create(string name, Guid actorId, CancellationToken ct = default);
    Task<Result> Rename(Guid groupId, string name, Guid actorId, CancellationToken ct = default);
    Task<Result> Delete(Guid groupId, Guid actorId, CancellationToken ct = default);
    /// <summary>Any member sets the project picture: JPEG, PNG or WebP up to 512 KB.</summary>
    Task<ResultT<long>> SetAvatar(Guid groupId, Guid actorId, byte[] data, CancellationToken ct = default);
    Task<Result> RemoveAvatar(Guid groupId, Guid actorId, CancellationToken ct = default);
    Task<ResultT<List<GroupMember>>> GetMembers(Guid groupId, Guid actorId, CancellationToken ct = default);
    Task<Result> RemoveMember(Guid groupId, Guid userId, Guid actorId, CancellationToken ct = default);
    Task<ResultT<List<InviteCode>>> GetInvites(Guid groupId, Guid actorId, CancellationToken ct = default);
    Task<ResultT<InviteCode>> CreateInvite(Guid groupId, Guid actorId, int? expiresInDays, int? maxUses,
        CancellationToken ct = default);
    Task<Result> RevokeInvite(Guid groupId, Guid inviteId, Guid actorId, CancellationToken ct = default);
    Task<ResultT<GroupSummary>> Join(string code, Guid actorId, CancellationToken ct = default);
    /// <summary>Not found for non-members, so other groups stay invisible.</summary>
    Task<Result> EnsureMember(Guid groupId, Guid actorId, CancellationToken ct = default);
    Task<Guid> GetPersonal(Guid actorId, CancellationToken ct = default);
}

public class GroupService : IGroupService
{
    private readonly IGroupRepository _groups;
    private readonly IAudioStorage _storage;

    public GroupService(IGroupRepository groups, IAudioStorage storage)
    {
        _groups = groups;
        _storage = storage;
    }

    public async Task<ResultT<List<GroupSummary>>> GetMine(Guid userId, CancellationToken ct = default) =>
        ResultT<List<GroupSummary>>.Success(await _groups.GetForUser(userId, ct));

    public async Task<ResultT<GroupSummary>> Get(Guid groupId, Guid actorId, CancellationToken ct = default)
    {
        var group = await _groups.GetForMember(groupId, actorId, ct);
        return group is null
            ? ResultT<GroupSummary>.Failures([GroupErrors.NotFound(groupId)])
            : ResultT<GroupSummary>.Success(group);
    }

    public async Task<ResultT<GroupSummary>> Create(string name, Guid actorId, CancellationToken ct = default)
    {
        var group = Group.Create(name, actorId);
        if (group.IsFailure) return ResultT<GroupSummary>.Failures(group.Errors);

        await _groups.Create(group.Value!, ct);
        return await Get(group.Value!.Id, actorId, ct);
    }

    public async Task<Result> Rename(Guid groupId, string name, Guid actorId, CancellationToken ct = default)
    {
        var access = await EnsureOwner(groupId, actorId, ct);
        if (access.IsFailure) return access;

        var validation = Group.ValidateName(name);
        if (validation.IsFailure) return validation;

        await _groups.Rename(groupId, name.Trim(), ct);
        return Result.Success;
    }

    public async Task<ResultT<long>> SetAvatar(Guid groupId, Guid actorId, byte[] data, CancellationToken ct = default)
    {
        var access = await EnsureSharedMember(groupId, actorId, ct);
        if (access.IsFailure) return ResultT<long>.Failures(access.Errors);

        // Same rule as user avatars: trust magic bytes, never the client's content type.
        var contentType = data.Length is > 0 and <= User.MAX_AVATAR_BYTES ? User.DetectImageType(data) : null;
        if (contentType is null) return ResultT<long>.Failures([Core.Errors.User.UserErrors.InvalidAvatar()]);

        return ResultT<long>.Success(await _groups.SetAvatar(groupId, data, contentType, ct));
    }

    public async Task<Result> RemoveAvatar(Guid groupId, Guid actorId, CancellationToken ct = default)
    {
        var access = await EnsureSharedMember(groupId, actorId, ct);
        if (access.IsFailure) return access;

        await _groups.RemoveAvatar(groupId, ct);
        return Result.Success;
    }

    public async Task<Result> Delete(Guid groupId, Guid actorId, CancellationToken ct = default)
    {
        var access = await EnsureOwner(groupId, actorId, ct);
        if (access.IsFailure) return access;

        await _groups.Delete(groupId, ct);
        await _storage.TryDeletePrefix(StorageKeys.Group(groupId));
        return Result.Success;
    }

    public async Task<ResultT<List<GroupMember>>> GetMembers(Guid groupId, Guid actorId, CancellationToken ct = default)
    {
        var access = await EnsureMember(groupId, actorId, ct);
        if (access.IsFailure) return ResultT<List<GroupMember>>.Failures(access.Errors);

        return ResultT<List<GroupMember>>.Success(await _groups.GetMembers(groupId, ct));
    }

    public async Task<Result> RemoveMember(Guid groupId, Guid userId, Guid actorId, CancellationToken ct = default)
    {
        var group = await _groups.GetForMember(groupId, actorId, ct);
        if (group is null) return Result.Failures([GroupErrors.NotFound(groupId)]);
        if (group.IsPersonal) return Result.Failures([GroupErrors.PersonalProject()]);
        var actorRole = group.Role;

        // Anyone may leave; only the owner may remove others.
        if (userId != actorId && actorRole != GroupRole.Owner) return Result.Failures([GroupErrors.OwnerOnly()]);

        var targetRole = await _groups.GetRole(groupId, userId, ct);
        if (targetRole is null) return Result.Failures([GroupErrors.MemberNotFound(userId)]);

        if (targetRole == GroupRole.Owner && await _groups.CountOwners(groupId, ct) <= 1)
            return Result.Failures([GroupErrors.LastOwnerCannotLeave()]);

        await _groups.RemoveMember(groupId, userId, ct);
        return Result.Success;
    }

    public async Task<ResultT<List<InviteCode>>> GetInvites(Guid groupId, Guid actorId, CancellationToken ct = default)
    {
        var access = await EnsureOwner(groupId, actorId, ct);
        if (access.IsFailure) return ResultT<List<InviteCode>>.Failures(access.Errors);

        return ResultT<List<InviteCode>>.Success(await _groups.GetActiveInvites(groupId, DateTime.UtcNow, ct));
    }

    public async Task<ResultT<InviteCode>> CreateInvite(Guid groupId, Guid actorId, int? expiresInDays, int? maxUses,
        CancellationToken ct = default)
    {
        var access = await EnsureOwner(groupId, actorId, ct);
        if (access.IsFailure) return ResultT<InviteCode>.Failures(access.Errors);

        var invite = InviteCode.Create(groupId, actorId, expiresInDays, maxUses);
        if (invite.IsFailure) return invite;

        await _groups.CreateInvite(invite.Value!, ct);
        return invite;
    }

    public async Task<Result> RevokeInvite(Guid groupId, Guid inviteId, Guid actorId, CancellationToken ct = default)
    {
        var access = await EnsureOwner(groupId, actorId, ct);
        if (access.IsFailure) return access;

        return await _groups.RevokeInvite(groupId, inviteId, DateTime.UtcNow, ct)
            ? Result.Success
            : Result.Failures([GroupErrors.InviteNotFound(inviteId)]);
    }

    public async Task<ResultT<GroupSummary>> Join(string code, Guid actorId, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var invite = await _groups.GetInviteByCode(InviteCode.Normalize(code), ct);
        if (invite is null || !invite.IsUsable(now))
            return ResultT<GroupSummary>.Failures([GroupErrors.InvalidInviteCode()]);

        // Checked before consuming so a repeat join does not burn a use.
        if (await _groups.GetRole(invite.GroupId, actorId, ct) is not null)
            return ResultT<GroupSummary>.Failures([GroupErrors.AlreadyMember()]);

        if (!await _groups.TryConsumeInvite(invite.Id, now, ct))
            return ResultT<GroupSummary>.Failures([GroupErrors.InvalidInviteCode()]);

        await _groups.AddMember(invite.GroupId, actorId, GroupRole.Member, ct);
        return await Get(invite.GroupId, actorId, ct);
    }

    public async Task<Result> EnsureMember(Guid groupId, Guid actorId, CancellationToken ct = default) =>
        await _groups.GetRole(groupId, actorId, ct) is null
            ? Result.Failures([GroupErrors.NotFound(groupId)])
            : Result.Success;

    public Task<Guid> GetPersonal(Guid actorId, CancellationToken ct = default) => _groups.EnsurePersonal(actorId, ct);

    /// <summary>Any member of a real project; the personal list is never shown as one.</summary>
    private async Task<Result> EnsureSharedMember(Guid groupId, Guid actorId, CancellationToken ct)
    {
        var group = await _groups.GetForMember(groupId, actorId, ct);
        if (group is null) return Result.Failures([GroupErrors.NotFound(groupId)]);
        return group.IsPersonal ? Result.Failures([GroupErrors.PersonalProject()]) : Result.Success;
    }

    /// <summary>Owner-only management; the personal list has none of it (no rename, invites, delete).</summary>
    private async Task<Result> EnsureOwner(Guid groupId, Guid actorId, CancellationToken ct)
    {
        var group = await _groups.GetForMember(groupId, actorId, ct);
        if (group is null) return Result.Failures([GroupErrors.NotFound(groupId)]);
        if (group.IsPersonal) return Result.Failures([GroupErrors.PersonalProject()]);
        return group.Role == GroupRole.Owner ? Result.Success : Result.Failures([GroupErrors.OwnerOnly()]);
    }
}
