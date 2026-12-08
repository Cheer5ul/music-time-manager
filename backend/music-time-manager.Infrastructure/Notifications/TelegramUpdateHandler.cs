using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Core.Errors;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Result;
using Telegram.Bot;
using Telegram.Bot.Exceptions;
using Telegram.Bot.Types;
using static music_time_manager.Infrastructure.Notifications.TelegramBotTexts;

namespace music_time_manager.Infrastructure.Notifications;

public class TelegramUpdateHandler
{
    private readonly ITelegramBotClient _botClient;
    private readonly ITelegramLinkService _linkService;
    private readonly ITelegramRepository _telegramRepository;

    public TelegramUpdateHandler(ITelegramBotClient botClient,
        ITelegramLinkService linkService,
        ITelegramRepository telegramRepository)
    {
        _botClient = botClient;
        _linkService = linkService;
        _telegramRepository = telegramRepository;
    }

    public async Task<Result> HandleUpdate(Update update, CancellationToken ct)
    {
        if (update.CallbackQuery is { } query)
        {
            await HandleLanguageButton(query, ct);
            return Result.Success;
        }

        if (update.Message is not { Text: { } text } message || string.IsNullOrWhiteSpace(text))
            return Result.Success;

        var chatId = message.Chat.Id;
        var parts = text.Split(' ', 2, StringSplitOptions.RemoveEmptyEntries);
        var command = parts[0].Split('@')[0].ToLowerInvariant();
        var savedLang = await _telegramRepository.GetLanguageByChatId(chatId, ct);
        var lang = savedLang ?? FromTelegram(message.From?.LanguageCode);

        switch (command)
        {
            case "/start" when parts.Length == 2:
                await Link(chatId, parts[1].Trim(), lang, ct);
                break;
            case "/start" or "/help":
                await _botClient.SendMessage(chatId, Help(lang, savedLang is not null),
                    replyMarkup: LanguageButtons(HelpScreen), cancellationToken: ct);
                break;
            case "/language":
                await _botClient.SendMessage(chatId, ChooseLanguage(lang),
                    replyMarkup: LanguageButtons(LanguageScreen), cancellationToken: ct);
                break;
        }

        return Result.Success;
    }

    private async Task Link(long chatId, string token, string lang, CancellationToken ct)
    {
        var result = await _linkService.LinkAsync(token, chatId, lang, ct);
        if (!result.IsFailure)
        {
            await _botClient.SendMessage(chatId, Linked(lang),
                replyMarkup: LanguageButtons(LinkedScreen), cancellationToken: ct);
            return;
        }

        var error = result.Errors.First();
        var reply = error.Code == TelegramErrors.TelegramAlreadyLinked().Code ? AlreadyLinked(lang)
            : error.Code == TelegramErrors.LinkTokenNotValidAnyMore().Code
              || error.Code == TelegramErrors.LinkTokenNotFound().Code ? LinkExpired(lang)
            : error.Description;
        await _botClient.SendMessage(chatId, reply, cancellationToken: ct);
    }

    private async Task HandleLanguageButton(CallbackQuery query, CancellationToken ct)
    {
        if (query.Data is { } data && ParseCallback(data) is var (lang, screen) && query.Message is { } message)
        {
            // An unlinked chat keeps no settings: the message still switches language, nothing is saved.
            var linked = await _telegramRepository.SetLanguage(message.Chat.Id, lang, ct);
            var text = screen switch
            {
                LinkedScreen => Linked(lang),
                HelpScreen => Help(lang, linked),
                _ => LanguageChanged(lang),
            };
            try
            {
                await _botClient.EditMessageText(message.Chat.Id, message.MessageId, text,
                    replyMarkup: LanguageButtons(screen), cancellationToken: ct);
            }
            catch (ApiRequestException ex) when (ex.Message.Contains("not modified"))
            {
                // The same language was picked again: nothing to change.
            }
        }

        await _botClient.AnswerCallbackQuery(query.Id, cancellationToken: ct);
    }
}
