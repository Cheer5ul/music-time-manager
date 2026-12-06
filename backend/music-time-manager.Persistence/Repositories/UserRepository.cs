using Microsoft.EntityFrameworkCore;
using music_time_manager.Core.Models;
using music_time_manager.Persistence.Entities;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Persistence.Repositories;

public class UserRepository : IUserRepository
{
    private readonly MusicTimeManagerDbContext _dbContext;
    public UserRepository(MusicTimeManagerDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public async Task<User?> GetByUsername(string username, CancellationToken ct)
    {
        var userEntity = await _dbContext.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.UserName == username, ct);

        if(userEntity == null) return null;

        return ToDomain(userEntity);
    }

    public async Task<User?> GetById(Guid id, CancellationToken ct)
    {
        var userEntity = await _dbContext.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == id, ct);

        if(userEntity == null) return null;

        return ToDomain(userEntity);
    }

    public async Task<(int CompletedCount, int MissedCound)> GetStats(Guid groupId, Guid userId, CancellationToken ct)
    {
        var completedTasksCount = await _dbContext.TaskAssignees
            .AsNoTracking()
            .Where(ta => ta.UserId == userId && ta.Task.GroupId == groupId && ta.Task.Status == Status.Done)
            .CountAsync(ct);

        var completedSubtasksCount = await _dbContext.SubtaskAssignees
            .AsNoTracking()
            .Where(sa => sa.UserId == userId && sa.Subtask.Task.GroupId == groupId && sa.Subtask.Status == Status.Done)
            .CountAsync(ct);

        var missedTaskCount = await _dbContext.TaskAssignees
            .AsNoTracking()
            .Where(ta => ta.UserId == userId
                         && ta.Task.GroupId == groupId
                         && ta.Task.Status != Status.Done
                         && ta.Task.DueDate.AddMinutes(ta.Task.DurationMinutes ?? 0) < DateTime.UtcNow)
            .CountAsync(ct);

        var missedSubtaskCount = await _dbContext.SubtaskAssignees
            .AsNoTracking()
            .Where(sa => sa.UserId == userId
                         && sa.Subtask.Task.GroupId == groupId
                         && sa.Subtask.Status != Status.Done
                         && sa.Subtask.Task.DueDate.AddMinutes(sa.Subtask.Task.DurationMinutes ?? 0) < DateTime.UtcNow)
            .CountAsync(ct);

        return (completedTasksCount + completedSubtasksCount, missedTaskCount + missedSubtaskCount);
    }

    public async Task Create(User user, CancellationToken ct)
    {
        var userEntity = new UserEntity()
        {
            Id = user.Id,
            UserName = user.UserName,
            PasswordHash = user.PasswordHash,
            Status = user.Status,
            IsSiteAdmin = user.IsSiteAdmin,
            CreatedAt = user.CreatedAt,
        };

        await _dbContext.Users.AddAsync(userEntity, ct);
        await _dbContext.SaveChangesAsync(ct);
    }

    public async Task UpdateUsername(Guid id, string newUsername, CancellationToken ct)
    {
        await _dbContext.Users
            .Where(u => u.Id == id)
            .ExecuteUpdateAsync(
                s => s.SetProperty(u => u.UserName, newUsername),
                ct);
    }

    public async Task UpdatePassword(Guid id, string newPassword, CancellationToken ct)
    {
        await _dbContext.Users.Where(u => u.Id == id)
            .ExecuteUpdateAsync(
                s => s.SetProperty(u => u.PasswordHash, newPassword),
                ct);
    }

    public async Task Delete(Guid id, CancellationToken ct)
    {
        await _dbContext.Users.Where(u => u.Id == id)
            .ExecuteDeleteAsync(ct);
    }

    public async Task<List<User>> GetByStatus(UserStatus? status, CancellationToken ct)
    {
        var query = _dbContext.Users.AsNoTracking();
        if (status is not null) query = query.Where(u => u.Status == status);

        var userEntities = await query.OrderBy(u => u.CreatedAt).ToListAsync(ct);
        return userEntities.Select(ToDomain).ToList();
    }

    public async Task<List<Guid>> GetSiteAdminIds(CancellationToken ct)
    {
        return await _dbContext.Users
            .Where(u => u.IsSiteAdmin)
            .Select(u => u.Id)
            .ToListAsync(ct);
    }

    public async Task UpdateStatus(Guid id, UserStatus status, CancellationToken ct)
    {
        await _dbContext.Users.Where(u => u.Id == id)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.Status, status), ct);
    }

    public async Task<bool> PromoteToSiteAdmin(string username, CancellationToken ct)
    {
        // Ambiguous name (legacy duplicates): promote nobody rather than the wrong account.
        if (await _dbContext.Users.CountAsync(u => u.UserName == username, ct) != 1) return false;

        var updated = await _dbContext.Users.Where(u => u.UserName == username)
            .ExecuteUpdateAsync(s => s
                .SetProperty(u => u.IsSiteAdmin, true)
                .SetProperty(u => u.Status, UserStatus.Approved), ct);
        return updated > 0;
    }

    private static User ToDomain(UserEntity u) =>
        User.Reconstitute(u.Id, u.UserName, u.PasswordHash, u.Status, u.IsSiteAdmin, u.CreatedAt, u.AvatarVersion, u.OnboardingDoneAt);

    public async Task<long> SetAvatar(Guid userId, byte[] data, string contentType, CancellationToken ct)
    {
        var version = DateTime.UtcNow.Ticks;
        var strategy = _dbContext.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await _dbContext.Database.BeginTransactionAsync(ct);
            await _dbContext.UserAvatars.Where(a => a.UserId == userId).ExecuteDeleteAsync(ct);
            _dbContext.UserAvatars.Add(new UserAvatarEntity { UserId = userId, Data = data, ContentType = contentType });
            await _dbContext.SaveChangesAsync(ct);
            await _dbContext.Users.Where(u => u.Id == userId)
                .ExecuteUpdateAsync(s => s.SetProperty(u => u.AvatarVersion, version), ct);
            await transaction.CommitAsync(ct);
        });
        _dbContext.ChangeTracker.Clear();
        return version;
    }

    public async Task SetOnboardingDone(Guid userId, DateTime? doneAt, CancellationToken ct) =>
        await _dbContext.Users.Where(u => u.Id == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.OnboardingDoneAt, doneAt), ct);

    public async Task RemoveAvatar(Guid userId, CancellationToken ct)
    {
        await _dbContext.UserAvatars.Where(a => a.UserId == userId).ExecuteDeleteAsync(ct);
        await _dbContext.Users.Where(u => u.Id == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.AvatarVersion, (long?)null), ct);
    }

    public async Task<(byte[] Data, string ContentType)?> GetAvatar(Guid userId, CancellationToken ct)
    {
        var avatar = await _dbContext.UserAvatars.AsNoTracking()
            .Where(a => a.UserId == userId)
            .Select(a => new { a.Data, a.ContentType })
            .FirstOrDefaultAsync(ct);
        return avatar is null ? null : (avatar.Data, avatar.ContentType);
    }

    public async Task AddRefreshToken(Guid userId, string tokenHash, DateTime expiresAt, CancellationToken ct)
    {
        // Drop this user's expired logins on the way, so the table does not grow forever.
        await _dbContext.RefreshTokens.Where(t => t.UserId == userId && t.ExpiresAt < DateTime.UtcNow)
            .ExecuteDeleteAsync(ct);
        _dbContext.RefreshTokens.Add(new RefreshTokenEntity
            { Id = Guid.NewGuid(), UserId = userId, TokenHash = tokenHash, ExpiresAt = expiresAt });
        await _dbContext.SaveChangesAsync(ct);
        _dbContext.ChangeTracker.Clear();
    }

    public async Task<Guid?> UseRefreshToken(string tokenHash, CancellationToken ct)
    {
        var token = await _dbContext.RefreshTokens.AsNoTracking()
            .Where(t => t.TokenHash == tokenHash)
            .Select(t => new { t.Id, t.UserId, t.ExpiresAt })
            .FirstOrDefaultAsync(ct);
        if (token is null) return null;

        // The delete decides who wins when two requests bring the same token at once.
        var deleted = await _dbContext.RefreshTokens.Where(t => t.Id == token.Id).ExecuteDeleteAsync(ct);
        if (deleted == 0 || token.ExpiresAt < DateTime.UtcNow) return null;
        return token.UserId;
    }

    public async Task RevokeRefreshToken(string tokenHash, CancellationToken ct) =>
        await _dbContext.RefreshTokens.Where(t => t.TokenHash == tokenHash).ExecuteDeleteAsync(ct);

    public async Task RevokeRefreshTokens(Guid userId, CancellationToken ct) =>
        await _dbContext.RefreshTokens.Where(t => t.UserId == userId).ExecuteDeleteAsync(ct);
}
