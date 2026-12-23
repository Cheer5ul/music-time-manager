using music_time_manager.Core.Models;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Persistence.Repositories;

public interface IUserRepository
{
    Task<User?> GetByUsername(string username, CancellationToken ct);
    Task<User?> GetByEmail(string email, CancellationToken ct);
    Task<User?> GetById(Guid id, CancellationToken ct);
    Task<(int CompletedCount, int MissedCound)> GetStats(Guid groupId, Guid userId, CancellationToken ct);
    Task Create(User user, CancellationToken ct);
    Task UpdateUsername(Guid id, string newUsername, CancellationToken ct);
    Task UpdatePassword(Guid id, string newPassword, CancellationToken ct);
    Task UpdateEmail(Guid id, string email, CancellationToken ct);
    Task SetConsent(Guid id, string version, CancellationToken ct);
    Task Delete(Guid id, CancellationToken ct);
    Task<List<User>> GetByStatus(UserStatus? status, CancellationToken ct);
    Task<List<Guid>> GetSiteAdminIds(CancellationToken ct);
    Task UpdateStatus(Guid id, UserStatus status, CancellationToken ct);
    /// <returns>The new avatar version.</returns>
    Task<long> SetAvatar(Guid userId, byte[] data, string contentType, CancellationToken ct);
    Task RemoveAvatar(Guid userId, CancellationToken ct);
    /// <summary>Null brings the intro tour back.</summary>
    Task SetOnboardingDone(Guid userId, DateTime? doneAt, CancellationToken ct);
    Task<(byte[] Data, string ContentType)?> GetAvatar(Guid userId, CancellationToken ct);
    /// <summary>Makes the user a site admin and approves them. False unless exactly one user has this name.</summary>
    Task<bool> PromoteToSiteAdmin(string username, CancellationToken ct);
    Task AddRefreshToken(Guid userId, string tokenHash, DateTime expiresAt, CancellationToken ct);
    /// <summary>Deletes the token (one use only) and returns its user, or null if it is unknown or expired.</summary>
    Task<Guid?> UseRefreshToken(string tokenHash, CancellationToken ct);
    Task RevokeRefreshToken(string tokenHash, CancellationToken ct);
    /// <summary>Signs the user out on every device.</summary>
    Task RevokeRefreshTokens(Guid userId, CancellationToken ct);
    /// <summary>Stores a new code in place of the old one. False if one was sent too recently or too many today.</summary>
    Task<bool> SaveEmailCode(string email, EmailCodePurpose purpose, string codeHash, CancellationToken ct);
    /// <summary>Uses up one attempt and returns the code's hash; null if there is no live code or no attempts left.</summary>
    Task<string?> TakeEmailCodeAttempt(string email, EmailCodePurpose purpose, CancellationToken ct);
    /// <summary>True for the one caller that removed it, so a code works once.</summary>
    Task<bool> DeleteEmailCode(string email, EmailCodePurpose purpose, CancellationToken ct);
}