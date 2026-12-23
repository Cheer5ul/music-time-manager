using music_time_manager.Core.Errors.User;
using music_time_manager.Core.Result;

namespace music_time_manager.Core.Models;

public class User
{
    public const int MAX_USERNAME_LENGTH = 100;
    public const int MIN_PASSWORD_LENGTH = 8;
    public const int MAX_PASSWORD_LENGTH = 128;
    public const int MIN_USERNAME_LENGTH = 3;
    public const int MAX_NEW_USERNAME_LENGTH = 32;
    // Latin letters, digits and _.- only: look-alike Cyrillic letters could impersonate "admin".
    private static readonly System.Text.RegularExpressions.Regex UsernamePattern =
        new("^[A-Za-z0-9_.-]+$", System.Text.RegularExpressions.RegexOptions.Compiled);
    private User(Guid id, string username, string passwordHash,
        UserStatus status, bool isSiteAdmin, DateTime createdAt, long? avatarVersion = null, DateTime? onboardingDoneAt = null,
        string? email = null)
    {
        Email = email;
        AvatarVersion = avatarVersion;
        OnboardingDoneAt = onboardingDoneAt;
        Id = id;
        UserName = username;
        PasswordHash = passwordHash;
        Status = status;
        IsSiteAdmin = isSiteAdmin;
        CreatedAt = createdAt;
    }
    public Guid Id { get; private set; }
    public string UserName  { get; private set; }
    public string PasswordHash {get; private set;}
    public UserStatus Status { get; private set; }
    public bool IsSiteAdmin { get; private set; }
    public DateTime CreatedAt { get; private set; }
    /// <summary>Changes on every upload, so avatar URLs can be cached forever. Null: no avatar.</summary>
    public long? AvatarVersion { get; private set; }
    /// <summary>When the user finished or skipped the intro tour. Null: show it.</summary>
    public DateTime? OnboardingDoneAt { get; private set; }
    /// <summary>Always confirmed by a code. Null: older accounts that have not attached one.</summary>
    public string? Email { get; private set; }

    public static ResultT<User> Create(string username, string passwordHash, string? email = null)
    {
        if (!IsValidNewUsername(username))
        {
            return ResultT<User>.Failures([UserErrors.InvalidUsername(username)]);
        }
        // New accounts wait for a site admin's approval.
        var user = new User(
            id: Guid.NewGuid(),
            username: username,
            passwordHash: passwordHash,
            status: UserStatus.Pending,
            isSiteAdmin: false,
            createdAt: DateTime.UtcNow,
            email: email);

        return ResultT<User>.Success(user);
    }

    public static User Reconstitute(Guid id, string username, string passwordHash,
        UserStatus status, bool isSiteAdmin, DateTime createdAt, long? avatarVersion = null, DateTime? onboardingDoneAt = null,
        string? email = null)
    {
        return new User(id, username, passwordHash, status, isSiteAdmin, createdAt, avatarVersion, onboardingDoneAt, email);
    }

    public const int MAX_AVATAR_BYTES = 512 * 1024;

    /// <summary>Content type from the file's first bytes; null if not JPEG, PNG or WebP.</summary>
    public static string? DetectImageType(ReadOnlySpan<byte> data)
    {
        if (data.Length >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF) return "image/jpeg";
        if (data.Length >= 8 && data[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })) return "image/png";
        if (data.Length >= 12 && data[..4].SequenceEqual("RIFF"u8) && data[8..12].SequenceEqual("WEBP"u8)) return "image/webp";
        return null;
    }

    public static bool IsValidNewUsername(string? username) =>
        username is not null
        && username.Length is >= MIN_USERNAME_LENGTH and <= MAX_NEW_USERNAME_LENGTH
        && UsernamePattern.IsMatch(username);

    public static Result.Result UpdateUsername(string username)
    {
        if (!IsValidNewUsername(username))
        {
            return Result.Result.Failures([UserErrors.InvalidUsername(username)]);
        }
        return Result.Result.Success;
    }

    public static Result.Result ValidatePassword(string password)
    {
        if (string.IsNullOrWhiteSpace(password) || password.Length is < MIN_PASSWORD_LENGTH or > MAX_PASSWORD_LENGTH)
        {
            return Result.Result.Failures([UserErrors.InvalidPassword()]);
        }
        return Result.Result.Success;
    }
}