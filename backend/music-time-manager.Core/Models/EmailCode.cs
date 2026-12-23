using System.Net.Mail;

namespace music_time_manager.Core.Models;

/// <summary>A code works only for what it was sent for: one that confirms an address cannot reset a password.</summary>
public enum EmailCodePurpose
{
    Confirm,
    ResetPassword
}

public static class EmailRules
{
    public const int MAX_LENGTH = 254;
    public const int MAX_CODE_ATTEMPTS = 5;
    /// <summary>Also caps guessing: 5 codes with 5 attempts each per day.</summary>
    public const int MAX_CODES_PER_DAY = 5;
    public static readonly TimeSpan CodeLifetime = TimeSpan.FromMinutes(15);
    public static readonly TimeSpan ResendDelay = TimeSpan.FromMinutes(1);

    /// <summary>Trimmed, lower-case address; null if it is not one.</summary>
    public static string? Normalize(string? email)
    {
        var value = email?.Trim().ToLowerInvariant();
        return value is { Length: > 0 and <= MAX_LENGTH }
               && MailAddress.TryCreate(value, out var parsed)
               // Rejects "Name <a@b.c>", which MailAddress accepts.
               && parsed.Address == value
               && parsed.Host.Contains('.')
            ? value
            : null;
    }
}
