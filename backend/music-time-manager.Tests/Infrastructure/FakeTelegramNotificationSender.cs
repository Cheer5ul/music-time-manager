using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Core.Result;

namespace music_time_manager.Tests.Infrastructure;

public sealed class FakeTelegramNotificationSender : ITelegramNotificationSender
{
    public Task SendTextAsync(long chatId, string text, CancellationToken ct = default) => Task.CompletedTask;

    public Task<Result> NotifyUserAsync(Guid userId, CancellationToken ct = default) =>
        Task.FromResult(Result.Success);

    public string BuildStartLink(string token) => $"https://t.me/test_bot?start={token}";

    public Task NotifySiteAdminsAsync(BotText text, CancellationToken ct = default) => Task.CompletedTask;

    public Task NotifyUsersAsync(IEnumerable<Guid> userIds, BotText text, CancellationToken ct = default) =>
        Task.CompletedTask;
}
