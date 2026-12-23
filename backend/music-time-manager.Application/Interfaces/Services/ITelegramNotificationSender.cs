using music_time_manager.Core.Result;

namespace music_time_manager.Application.Interfaces.Services;

public interface ITelegramNotificationSender
{
    Task SendTextAsync(long chatId, string text, CancellationToken ct = default);
    string BuildStartLink(string token);
    /// <summary>Best effort: sends text to every site admin with a linked bot, never throws.</summary>
    Task NotifySiteAdminsAsync(BotText text, CancellationToken ct = default);
    /// <summary>For messages that must not get lost: false if no site admin received it.</summary>
    Task<bool> TryReachSiteAdminAsync(BotText text, CancellationToken ct = default);
    /// <summary>Best effort: sends text to each of the users who linked the bot, never throws.</summary>
    Task NotifyUsersAsync(IEnumerable<Guid> userIds, BotText text, CancellationToken ct = default);
}

/// <summary>A bot message in both languages; each user gets the one picked in the bot.</summary>
public sealed record BotText(string Ru, string En)
{
    public string For(string language) => language == "en" ? En : Ru;

    /// <summary>Longer task titles end in "…", as calendar notifications do.</summary>
    public const int TitleMax = 80;
    private const int ProjectMax = 40;

    public static string Clip(string text, int max = TitleMax)
    {
        text = text.Trim();
        if (text.Length <= max) return text;
        var cut = text[..(max - 1)];
        // Never split an emoji in half.
        if (char.IsHighSurrogate(cut[^1])) cut = cut[..^1];
        return cut.TrimEnd() + "…";
    }

    /// <summary>Puts the project on its own first line, so every task message says where the task lives.</summary>
    public BotText InProject(string? project)
    {
        if (string.IsNullOrWhiteSpace(project)) return this;
        var line = $"📁 {Clip(project, ProjectMax)}\n";
        return new BotText(line + Ru, line + En);
    }
}