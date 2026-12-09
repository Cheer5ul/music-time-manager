using System.Security.Cryptography;
using music_time_manager.Core.Errors;
using music_time_manager.Core.Result;

namespace music_time_manager.Core.Models;

public enum GroupRole
{
    Owner,
    Member
}

public class Group
{
    public const int MAX_NAME_LENGTH = 100;

    private Group(Guid id, string name, Guid createdBy, DateTime createdAt)
    {
        Id = id;
        Name = name;
        CreatedBy = createdBy;
        CreatedAt = createdAt;
    }

    public Guid Id { get; }
    public string Name { get; }
    public Guid CreatedBy { get; }
    public DateTime CreatedAt { get; }

    public static ResultT<Group> Create(string name, Guid createdBy)
    {
        var validation = ValidateName(name);
        if (validation.IsFailure) return ResultT<Group>.Failures(validation.Errors);

        return ResultT<Group>.Success(new Group(Guid.NewGuid(), name.Trim(), createdBy, DateTime.UtcNow));
    }

    /// <summary>A user's private task list: hidden from project lists, no invites, cannot be renamed or deleted.</summary>
    public static Group CreatePersonal(Guid userId) => new(Guid.NewGuid(), "Personal", userId, DateTime.UtcNow);

    public static Group Reconstitute(Guid id, string name, Guid createdBy, DateTime createdAt) =>
        new(id, name, createdBy, createdAt);

    public static Result.Result ValidateName(string name) =>
        string.IsNullOrWhiteSpace(name) || name.Trim().Length > MAX_NAME_LENGTH
            ? Result.Result.Failures([GroupErrors.InvalidName(name)])
            : Result.Result.Success;
}

/// <summary>A group seen by one of its members.</summary>
public record GroupSummary(Guid Id, string Name, GroupRole Role, int MemberCount, DateTime CreatedAt, bool IsPersonal = false,
    long? AvatarVersion = null);

public record GroupMember(Guid UserId, string Username, GroupRole Role, DateTime JoinedAt, long? AvatarVersion);

public class InviteCode
{
    public const int CODE_LENGTH = 8;
    // No 0/O, 1/I/L: codes get read aloud and retyped.
    private const string Alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    public static readonly TimeSpan DefaultLifetime = TimeSpan.FromDays(7);

    private InviteCode(Guid id, Guid groupId, string code, Guid createdBy, DateTime createdAt,
        DateTime expiresAt, int? maxUses, int usedCount, DateTime? revokedAt)
    {
        Id = id;
        GroupId = groupId;
        Code = code;
        CreatedBy = createdBy;
        CreatedAt = createdAt;
        ExpiresAt = expiresAt;
        MaxUses = maxUses;
        UsedCount = usedCount;
        RevokedAt = revokedAt;
    }

    public Guid Id { get; }
    public Guid GroupId { get; }
    /// <summary>Stored without separator, e.g. K7M2QXPA.</summary>
    public string Code { get; }
    public Guid CreatedBy { get; }
    public DateTime CreatedAt { get; }
    public DateTime ExpiresAt { get; }
    public int? MaxUses { get; }
    public int UsedCount { get; }
    public DateTime? RevokedAt { get; }

    /// <summary>K7M2-QXPA: easier to read and dictate.</summary>
    public string DisplayCode => $"{Code[..4]}-{Code[4..]}";

    public bool IsUsable(DateTime now) =>
        RevokedAt is null && ExpiresAt > now && (MaxUses is null || UsedCount < MaxUses);

    public static ResultT<InviteCode> Create(Guid groupId, Guid createdBy, int? expiresInDays, int? maxUses)
    {
        if (expiresInDays is < 1 or > 30 || maxUses is < 1 or > 1000)
            return ResultT<InviteCode>.Failures([GroupErrors.InvalidInviteSettings()]);

        var now = DateTime.UtcNow;
        var lifetime = expiresInDays is null ? DefaultLifetime : TimeSpan.FromDays(expiresInDays.Value);
        var code = new string(RandomNumberGenerator.GetItems<char>(Alphabet, CODE_LENGTH));

        return ResultT<InviteCode>.Success(
            new InviteCode(Guid.NewGuid(), groupId, code, createdBy, now, now + lifetime, maxUses, 0, null));
    }

    public static InviteCode Reconstitute(Guid id, Guid groupId, string code, Guid createdBy, DateTime createdAt,
        DateTime expiresAt, int? maxUses, int usedCount, DateTime? revokedAt) =>
        new(id, groupId, code, createdBy, createdAt, expiresAt, maxUses, usedCount, revokedAt);

    /// <summary>Accepts what people type: lower case, dashes, spaces.</summary>
    public static string Normalize(string input) =>
        new((input ?? string.Empty).ToUpperInvariant().Where(c => c is not ('-' or ' ')).ToArray());
}
