using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Core.Result;

namespace music_time_manager.Tests.Infrastructure;

public sealed class FakeTelegramNotificationSender : ITelegramNotificationSender
{
    public Task SendTextAsync(long chatId, string text, CancellationToken ct = default) => Task.CompletedTask;

    public string BuildStartLink(string token) => $"https://t.me/test_bot?start={token}";

    /// <summary>Null: no admin has linked the bot.</summary>
    public List<string>? AdminInbox { get; set; } = [];

    public Task<bool> TryReachSiteAdminAsync(BotText text, CancellationToken ct = default)
    {
        AdminInbox?.Add(text.Ru);
        return Task.FromResult(AdminInbox is not null);
    }

    public Task NotifySiteAdminsAsync(BotText text, CancellationToken ct = default) => Task.CompletedTask;

    public Task NotifyUsersAsync(IEnumerable<Guid> userIds, BotText text, CancellationToken ct = default) =>
        Task.CompletedTask;
}
