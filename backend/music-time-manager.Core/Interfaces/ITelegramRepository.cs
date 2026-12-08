using music_time_manager.Core.Models;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Core.Interfaces;

public interface ITelegramRepository
{
    Task<TelegramLinkToken?> GetLinkTokenByUserId(Guid userId, CancellationToken ct);
    Task<TelegramLink?> GetLinkByUserId(Guid userId, CancellationToken ct);
    Task<Guid?> GetUserIdByLinkToken(string token, CancellationToken ct);
    Task<DateTime?> GetLinkTokenExpiresAt(string token, CancellationToken ct);
    Task<long?> GetChatIdByUserId(Guid userId, CancellationToken ct);
    Task CreateTelegramLinkToken(TelegramLinkToken tgLinkToken, CancellationToken ct);
    Task LinkTelegramAsync(TelegramLink telegramLink, CancellationToken ct);
    Task UpdateLinkToken(Guid userId, string newToken, CancellationToken ct);
    Task UnlinkAccount(Guid userId, CancellationToken ct);
    /// <summary>Null when the chat is not linked to any account.</summary>
    Task<string?> GetLanguageByChatId(long chatId, CancellationToken ct);
    /// <summary>False when the chat is not linked to any account.</summary>
    Task<bool> SetLanguage(long chatId, string language, CancellationToken ct);
}