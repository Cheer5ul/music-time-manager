using Microsoft.EntityFrameworkCore;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Persistence.Entities;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Persistence.Repositories;

public class GroupRepository : IGroupRepository
{
    private readonly MusicTimeManagerDbContext _dbContext;

    public GroupRepository(MusicTimeManagerDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public async Task<List<GroupSummary>> GetForUser(Guid userId, CancellationToken ct)
    {
        return await _dbContext.GroupMembers
            .AsNoTracking()
            .Where(m => m.UserId == userId && !m.Group.IsPersonal)
            .OrderBy(m => m.JoinedAt)
            .Select(m => new GroupSummary(m.GroupId, m.Group.Name, m.Role, m.Group.Members.Count, m.Group.CreatedAt,
                false, m.Group.AvatarVersion))
            .ToListAsync(ct);
    }

    public async Task<GroupSummary?> GetForMember(Guid groupId, Guid userId, CancellationToken ct)
    {
        return await _dbContext.GroupMembers
            .AsNoTracking()
            .Where(m => m.GroupId == groupId && m.UserId == userId)
            .Select(m => new GroupSummary(m.GroupId, m.Group.Name, m.Role, m.Group.Members.Count, m.Group.CreatedAt, m.Group.IsPersonal,
                m.Group.AvatarVersion))
            .FirstOrDefaultAsync(ct);
    }

    public async Task<GroupRole?> GetRole(Guid groupId, Guid userId, CancellationToken ct)
    {
        return await _dbContext.GroupMembers
            .Where(m => m.GroupId == groupId && m.UserId == userId)
            .Select(m => (GroupRole?)m.Role)
            .FirstOrDefaultAsync(ct);
    }

    public async Task Create(Group group, CancellationToken ct)
    {
        // Group and its owner are saved together: a group never exists without an owner.
        _dbContext.Groups.Add(new GroupEntity
        {
            Id = group.Id,
            Name = group.Name,
            CreatedBy = group.CreatedBy,
            CreatedAt = group.CreatedAt,
            Members =
            {
                new GroupMemberEntity { UserId = group.CreatedBy, Role = GroupRole.Owner, JoinedAt = group.CreatedAt }
            }
        });
        await _dbContext.SaveChangesAsync(ct);
    }

    public async Task<Guid?> GetPersonalId(Guid userId, CancellationToken ct)
    {
        return await _dbContext.Groups
            .Where(g => g.IsPersonal && g.CreatedBy == userId)
            .Select(g => (Guid?)g.Id)
            .FirstOrDefaultAsync(ct);
    }

    public async Task<Guid> EnsurePersonal(Guid userId, CancellationToken ct)
    {
        var existing = await GetPersonalId(userId, ct);
        if (existing is not null) return existing.Value;

        var group = Group.CreatePersonal(userId);
        _dbContext.Groups.Add(new GroupEntity
        {
            Id = group.Id,
            Name = group.Name,
            CreatedBy = userId,
            CreatedAt = group.CreatedAt,
            IsPersonal = true,
            Members = { new GroupMemberEntity { UserId = userId, Role = GroupRole.Owner, JoinedAt = group.CreatedAt } }
        });
        try
        {
            await _dbContext.SaveChangesAsync(ct);
            return group.Id;
        }
        catch (DbUpdateException)
        {
            // Another request created it first (unique index): use that one.
            _dbContext.ChangeTracker.Clear();
            return (await GetPersonalId(userId, ct))!.Value;
        }
    }

    public async Task Rename(Guid groupId, string name, CancellationToken ct)
    {
        await _dbContext.Groups.Where(g => g.Id == groupId)
            .ExecuteUpdateAsync(s => s.SetProperty(g => g.Name, name), ct);
    }

    public async Task<long> SetAvatar(Guid groupId, byte[] data, string contentType, CancellationToken ct)
    {
        var version = DateTime.UtcNow.Ticks;
        var strategy = _dbContext.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await _dbContext.Database.BeginTransactionAsync(ct);
            await _dbContext.GroupAvatars.Where(a => a.GroupId == groupId).ExecuteDeleteAsync(ct);
            _dbContext.GroupAvatars.Add(new GroupAvatarEntity { GroupId = groupId, Data = data, ContentType = contentType });
            await _dbContext.SaveChangesAsync(ct);
            await _dbContext.Groups.Where(g => g.Id == groupId)
                .ExecuteUpdateAsync(s => s.SetProperty(g => g.AvatarVersion, version), ct);
            await transaction.CommitAsync(ct);
        });
        _dbContext.ChangeTracker.Clear();
        return version;
    }

    public async Task RemoveAvatar(Guid groupId, CancellationToken ct)
    {
        await _dbContext.GroupAvatars.Where(a => a.GroupId == groupId).ExecuteDeleteAsync(ct);
        await _dbContext.Groups.Where(g => g.Id == groupId)
            .ExecuteUpdateAsync(s => s.SetProperty(g => g.AvatarVersion, (long?)null), ct);
    }

    public async Task<(byte[] Data, string ContentType)?> GetAvatar(Guid groupId, CancellationToken ct)
    {
        var avatar = await _dbContext.GroupAvatars.AsNoTracking()
            .Where(a => a.GroupId == groupId)
            .Select(a => new { a.Data, a.ContentType })
            .FirstOrDefaultAsync(ct);
        return avatar is null ? null : (avatar.Data, avatar.ContentType);
    }

    public async Task Delete(Guid groupId, CancellationToken ct)
    {
        // Database cascades take members, invites, tasks, subtasks and assignments with it.
        await _dbContext.Groups.Where(g => g.Id == groupId).ExecuteDeleteAsync(ct);
    }

    public async Task<List<GroupMember>> GetMembers(Guid groupId, CancellationToken ct)
    {
        return await _dbContext.GroupMembers
            .AsNoTracking()
            .Where(m => m.GroupId == groupId)
            // Role is stored as text, so sort by an explicit rank: owners first.
            .OrderBy(m => m.Role == GroupRole.Owner ? 0 : 1).ThenBy(m => m.JoinedAt)
            .Select(m => new GroupMember(m.UserId, m.User.UserName, m.Role, m.JoinedAt, m.User.AvatarVersion))
            .ToListAsync(ct);
    }

    public async Task<int> CountOwners(Guid groupId, CancellationToken ct)
    {
        return await _dbContext.GroupMembers
            .CountAsync(m => m.GroupId == groupId && m.Role == GroupRole.Owner, ct);
    }

    public async Task AddMember(Guid groupId, Guid userId, GroupRole role, CancellationToken ct)
    {
        _dbContext.GroupMembers.Add(new GroupMemberEntity
        {
            GroupId = groupId, UserId = userId, Role = role, JoinedAt = DateTime.UtcNow
        });
        await _dbContext.SaveChangesAsync(ct);
    }

    public async Task RemoveMember(Guid groupId, Guid userId, CancellationToken ct)
    {
        // Leaving a group also drops the user's assignments there, in one transaction.
        var strategy = _dbContext.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await _dbContext.Database.BeginTransactionAsync(ct);

            await _dbContext.SubtaskAssignees
                .Where(sa => sa.UserId == userId && sa.Subtask.Task.GroupId == groupId)
                .ExecuteDeleteAsync(ct);
            await _dbContext.TaskAssignees
                .Where(ta => ta.UserId == userId && ta.Task.GroupId == groupId)
                .ExecuteDeleteAsync(ct);
            await _dbContext.GroupMembers
                .Where(m => m.GroupId == groupId && m.UserId == userId)
                .ExecuteDeleteAsync(ct);

            await transaction.CommitAsync(ct);
        });
    }

    public async Task<List<InviteCode>> GetActiveInvites(Guid groupId, DateTime now, CancellationToken ct)
    {
        var entities = await _dbContext.InviteCodes
            .AsNoTracking()
            .Where(i => i.GroupId == groupId && i.RevokedAt == null && i.ExpiresAt > now
                        && (i.MaxUses == null || i.UsedCount < i.MaxUses))
            .OrderByDescending(i => i.CreatedAt)
            .ToListAsync(ct);
        return entities.Select(ToDomain).ToList();
    }

    public async Task<InviteCode?> GetInviteByCode(string code, CancellationToken ct)
    {
        var entity = await _dbContext.InviteCodes.AsNoTracking().FirstOrDefaultAsync(i => i.Code == code, ct);
        return entity is null ? null : ToDomain(entity);
    }

    public async Task CreateInvite(InviteCode invite, CancellationToken ct)
    {
        _dbContext.InviteCodes.Add(new InviteCodeEntity
        {
            Id = invite.Id,
            GroupId = invite.GroupId,
            Code = invite.Code,
            CreatedBy = invite.CreatedBy,
            CreatedAt = invite.CreatedAt,
            ExpiresAt = invite.ExpiresAt,
            MaxUses = invite.MaxUses,
            UsedCount = invite.UsedCount,
        });
        await _dbContext.SaveChangesAsync(ct);
    }

    public async Task<bool> RevokeInvite(Guid groupId, Guid inviteId, DateTime now, CancellationToken ct)
    {
        var updated = await _dbContext.InviteCodes
            .Where(i => i.Id == inviteId && i.GroupId == groupId && i.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.RevokedAt, now), ct);
        return updated > 0;
    }

    public async Task<bool> TryConsumeInvite(Guid inviteId, DateTime now, CancellationToken ct)
    {
        // Conditions in the UPDATE itself, so two people cannot both take the last use.
        var updated = await _dbContext.InviteCodes
            .Where(i => i.Id == inviteId && i.RevokedAt == null && i.ExpiresAt > now
                        && (i.MaxUses == null || i.UsedCount < i.MaxUses))
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.UsedCount, i => i.UsedCount + 1), ct);
        return updated > 0;
    }

    private static InviteCode ToDomain(InviteCodeEntity i) =>
        InviteCode.Reconstitute(i.Id, i.GroupId, i.Code, i.CreatedBy, i.CreatedAt, i.ExpiresAt,
            i.MaxUses, i.UsedCount, i.RevokedAt);
}
