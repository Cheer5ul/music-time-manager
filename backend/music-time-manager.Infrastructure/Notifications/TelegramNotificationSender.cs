using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Application.Services;
using music_time_manager.Core.Errors;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Result;
using music_time_manager.Infrastructure.Options;
using music_time_manager.Persistence.Repositories;
using Telegram.Bot;

namespace music_time_manager.Infrastructure.Notifications;

public class TelegramNotificationSender : ITelegramNotificationSender
{
    private readonly ITelegramBotClient _botClient;
    private readonly TelegramOptions _tgOptions;
    private readonly IUserRepository _userRepository;
    private readonly ITelegramRepository _telegramRepository;
    private readonly ILogger<TelegramNotificationSender> _logger;

    public TelegramNotificationSender(
        ITelegramBotClient botClient,
        IOptions<TelegramOptions> options,
        IUserRepository userRepository,
        ITelegramRepository telegramRepository,
        ILogger<TelegramNotificationSender> logger)
    {
        _logger = logger;
        _botClient = botClient;
        _tgOptions = options.Value;
        _userRepository = userRepository;
        _telegramRepository = telegramRepository;
    }
    
    public async Task SendTextAsync(long chatId, string text, CancellationToken ct = default)
    {
        await _botClient.SendMessage(chatId, text, cancellationToken: ct); 
    }

    public string BuildStartLink(string token) 
        => $"https://t.me/{_tgOptions.BotUsername}?start={token}";

    public async Task NotifySiteAdminsAsync(BotText text, CancellationToken ct = default)
    {
        try
        {
            foreach (var adminId in await _userRepository.GetSiteAdminIds(ct))
                await SendToUser(adminId, text, ct);
        }
        catch (Exception ex)
        {
            // A Telegram outage must not break the action that triggered the notification.
            _logger.LogWarning(ex, "Failed to notify site admins");
        }
    }

    public async Task<bool> TryReachSiteAdminAsync(BotText text, CancellationToken ct = default)
    {
        var reached = false;
        foreach (var adminId in await _userRepository.GetSiteAdminIds(ct))
        {
            try
            {
                reached |= await SendToUser(adminId, text, ct);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to reach site admin {UserId}", adminId);
            }
        }
        return reached;
    }

    public async Task NotifyUsersAsync(IEnumerable<Guid> userIds, BotText text, CancellationToken ct = default)
    {
        foreach (var userId in userIds)
        {
            try
            {
                await SendToUser(userId, text, ct);
            }
            catch (Exception ex)
            {
                // A Telegram outage or a blocked bot must not break the action that triggered the notification.
                _logger.LogWarning(ex, "Failed to notify user {UserId}", userId);
            }
        }
    }

    /// <returns>False: this user has not linked the bot.</returns>
    private async Task<bool> SendToUser(Guid userId, BotText text, CancellationToken ct)
    {
        var link = await _telegramRepository.GetLinkByUserId(userId, ct);
        if (link is null) return false;
        await _botClient.SendMessage(link.ChatId, text.For(link.Language), cancellationToken: ct);
        return true;
    }
}
