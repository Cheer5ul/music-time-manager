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

    public async Task<Result> NotifyUserAsync(Guid userId, CancellationToken ct = default)
    {
        var chatId = await _telegramRepository.GetChatIdByUserId(userId, ct);
        if (chatId is null)
            return ResultT<string>.Failures([
                TelegramErrors.UnableToNotifyUser(
                    _userRepository.GetById(userId, ct).Result.UserName)
            ]);

        string text = "You received a new task.";
        
        await _botClient.SendMessage(chatId, text, cancellationToken: ct);

        return Result.Success;
    }

    public string BuildStartLink(string token) 
        => $"https://t.me/{_tgOptions.BotUsername}?start={token}";

    public async Task NotifySiteAdminsAsync(string text, CancellationToken ct = default)
    {
        try
        {
            foreach (var adminId in await _userRepository.GetSiteAdminIds(ct))
            {
                var chatId = await _telegramRepository.GetChatIdByUserId(adminId, ct);
                if (chatId is not null) await _botClient.SendMessage(chatId, text, cancellationToken: ct);
            }
        }
        catch (Exception ex)
        {
            // A Telegram outage must not break the action that triggered the notification.
            _logger.LogWarning(ex, "Failed to notify site admins");
        }
    }

    public async Task NotifyUsersAsync(IEnumerable<Guid> userIds, string text, CancellationToken ct = default)
    {
        foreach (var userId in userIds)
        {
            try
            {
                var chatId = await _telegramRepository.GetChatIdByUserId(userId, ct);
                if (chatId is not null) await _botClient.SendMessage(chatId, text, cancellationToken: ct);
            }
            catch (Exception ex)
            {
                // A Telegram outage or a blocked bot must not break the action that triggered the notification.
                _logger.LogWarning(ex, "Failed to notify user {UserId}", userId);
            }
        }
    }
}
