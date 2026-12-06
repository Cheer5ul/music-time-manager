namespace music_time_manager.Persistence.Entities;

/// <summary>A long-lived login, so the mobile app does not sign the user out. Only the SHA-256 of the token is kept.</summary>
public class RefreshTokenEntity
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public UserEntity User { get; set; } = null!;
    public string TokenHash { get; set; } = string.Empty;
    public DateTime ExpiresAt { get; set; }
}
