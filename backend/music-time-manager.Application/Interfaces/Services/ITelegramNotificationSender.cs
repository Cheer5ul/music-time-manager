using music_time_manager.Core.Result;

namespace music_time_manager.Application.Interfaces.Services;

public interface ITelegramNotificationSender
{
    Task SendTextAsync(long chatId, string text, CancellationToken ct = default);
    Task<Result> NotifyUserAsync(Guid userId, CancellationToken ct = default);
    string BuildStartLink(string token);
    /// <summary>Best effort: sends text to every site admin with a linked bot, never throws.</summary>
    Task NotifySiteAdminsAsync(string text, CancellationToken ct = default);
    /// <summary>Best effort: sends text to each of the users who linked the bot, never throws.</summary>
    Task NotifyUsersAsync(IEnumerable<Guid> userIds, string text, CancellationToken ct = default);
}