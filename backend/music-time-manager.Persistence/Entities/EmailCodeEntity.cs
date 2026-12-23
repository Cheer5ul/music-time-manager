using music_time_manager.Core.Models;

namespace music_time_manager.Persistence.Entities;

/// <summary>The latest code sent to an address. No user: at sign-up the account does not exist yet.</summary>
public class EmailCodeEntity
{
    public string Email { get; set; } = string.Empty;
    public EmailCodePurpose Purpose { get; set; }
    public string CodeHash { get; set; } = string.Empty;
    public DateTime SentAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public int Attempts { get; set; }
    public DateTime FirstSentAt { get; set; }
    public int SentCount { get; set; }
}
