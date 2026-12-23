using music_time_manager.Core.Models;
using music_time_manager.Core.Result;

namespace music_time_manager.Application.Services;

/// <summary>A short-lived access JWT plus a long-lived refresh token that buys new ones.</summary>
public record AuthTokens(string AccessToken, string RefreshToken, DateTime RefreshExpiresAt);

public interface IUserService
{
    Task<Result> Create(string username, string password, string? email, string? emailCode, string? consentVersion, CancellationToken ct = default);
    /// <summary>Sends the code that proves the address belongs to the person.</summary>
    Task<Result> SendEmailCode(string email, CancellationToken ct = default);
    /// <summary>Does not reveal whether an account has this email.</summary>
    Task<Result> SendPasswordResetCode(string email, CancellationToken ct = default);
    /// <summary>Sets a new password by the emailed code and signs the user out everywhere.</summary>
    Task<Result> ResetPassword(string email, string code, string newPassword, CancellationToken ct = default);
    /// <summary>Attaches an email. Replacing an existing one also needs the current password.</summary>
    Task<Result> SetEmail(Guid id, string email, string code, string? currentPassword, CancellationToken ct = default);
    /// <summary>Accounts made before consent existed must send it; a null version means the app cannot ask.</summary>
    Task<ResultT<AuthTokens>> Login(string username, string password, string? consentVersion, CancellationToken ct = default);
    /// <summary>Swaps a refresh token for new tokens; null if it is unknown, expired, used or the user lost access.</summary>
    Task<AuthTokens?> Refresh(string refreshToken, CancellationToken ct = default);
    System.Threading.Tasks.Task Logout(string refreshToken, CancellationToken ct = default);
    /// <summary>Signs the user out everywhere and returns fresh tokens for the current device.</summary>
    Task<AuthTokens?> RestartSessions(Guid userId, CancellationToken ct = default);
    Task<ResultT<User>> GetByUsername(string username, CancellationToken ct = default);
    Task<ResultT<User>> GetById(Guid id, CancellationToken ct = default);
    Task<ResultT<(int CompletedCount, int MissedCound)>> GetStats(Guid groupId, Guid userId, CancellationToken ct = default);
    Task<Result> UpdateUsername(Guid id, string newUsername, CancellationToken ct = default);
    Task<Result> UpdatePassword(Guid id, string currentPassword, string newPassword, CancellationToken ct = default);
    /// <summary>Passes a personal data request (copy, deletion, ...) to the site admin.</summary>
    Task<Result> SendDataRequest(Guid id, string text, CancellationToken ct = default);
    Task<Result> Delete(Guid id, CancellationToken ct = default);
    Task<ResultT<List<User>>> GetByStatus(UserStatus? status, CancellationToken ct = default);
    Task<ResultT<long>> SetAvatar(Guid userId, byte[] data, CancellationToken ct = default);
    Task<Result> SetStatus(Guid actorId, Guid userId, UserStatus status, CancellationToken ct = default);
}