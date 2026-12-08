using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Telegram.Bot;
using Telegram.Bot.Polling;
using Telegram.Bot.Types;
using Telegram.Bot.Types.Enums;

namespace music_time_manager.Infrastructure.Notifications;

public sealed class TelegramPollingService : BackgroundService
{
    private readonly ITelegramBotClient _botClient;
    private readonly IServiceScopeFactory _serviceScopeFactory;
    private readonly ILogger<TelegramPollingService> _logger;

    public TelegramPollingService(
        ITelegramBotClient botClient,
        IServiceScopeFactory serviceScopeFactory,
        ILogger<TelegramPollingService> logger)
    {
        _botClient = botClient;
        _serviceScopeFactory = serviceScopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Telegram being down or misconfigured must not take the whole API down: retry in the background.
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await _botClient.DeleteWebhook(cancellationToken: stoppingToken);
                await TelegramBotTexts.SetCommands(_botClient, stoppingToken);
                break;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Telegram is unavailable, notifications are off. Retrying in 1 minute");
                await Task.Delay(TimeSpan.FromMinutes(1), stoppingToken);
            }
        }

        _botClient.StartReceiving(
            updateHandler: HandleUpdateAsync,
            errorHandler: HandleErrorAsync,
            receiverOptions: new ReceiverOptions() {AllowedUpdates = [UpdateType.Message, UpdateType.CallbackQuery] },
            cancellationToken: stoppingToken);
    }

    private async Task HandleUpdateAsync(ITelegramBotClient botClient, Update update,
        CancellationToken cancellationToken)
    {
        using var scope = _serviceScopeFactory.CreateScope();
        var handler = scope.ServiceProvider.GetRequiredService<TelegramUpdateHandler>();
        
        var result = await handler.HandleUpdate(update, cancellationToken);
        if(result.IsFailure)
        {
            _logger.LogWarning("Telegram update {UpdateId} failed", update.Id);
        }
    }

    private Task HandleErrorAsync(ITelegramBotClient botClient, Exception exception, HandleErrorSource source,
        CancellationToken ct)
    {
        _logger.LogError(exception, "Telegram polling error ({Source})", source);
        return Task.CompletedTask;
    }
}