using Telegram.Bot;
using Telegram.Bot.Types;
using Telegram.Bot.Types.ReplyMarkups;

namespace music_time_manager.Infrastructure.Notifications;

/// <summary>What the bot says on its own, in Russian and English.</summary>
public static class TelegramBotTexts
{
    public const string Ru = "ru";
    public const string En = "en";

    /// <summary>Screens a language button re-renders in the new language.</summary>
    public const string LinkedScreen = "linked";
    public const string HelpScreen = "help";
    public const string LanguageScreen = "language";

    private const string CallbackPrefix = "lang:";

    /// <summary>Default for a chat that has not picked a language: Russian for Russian-speaking Telegram clients.</summary>
    public static string FromTelegram(string? languageCode) =>
        languageCode is "ru" or "uk" or "be" or "kk" ? Ru : En;

    public static string Linked(string lang) => lang == En
        ? "✅ Telegram is linked to your TrackFlow account. Notifications will arrive here.\n\nChange the language with the buttons below or with /language."
        : "✅ Telegram привязан к вашему аккаунту TrackFlow. Сюда будут приходить уведомления.\n\nЯзык можно сменить кнопками ниже или командой /language.";

    public static string Help(string lang, bool linked) => lang == En
        ? "🎵 The TrackFlow bot sends you notifications: new tasks, task handoffs, new releases and tracks, marks on your tracks and comments under your beats.\n\n"
          + (linked ? "✅ Your account is linked." : "Not linked yet: open the Telegram link from your TrackFlow profile.")
          + "\n\n/help — this help\n/language — change the language"
        : "🎵 Бот TrackFlow присылает уведомления: новые задания, передачи заданий, новые релизы и треки, замечания к вашим трекам и комментарии к вашим битам.\n\n"
          + (linked ? "✅ Аккаунт привязан." : "Аккаунт ещё не привязан: откройте ссылку на Telegram из профиля в TrackFlow.")
          + "\n\n/help — эта справка\n/language — сменить язык";

    public static string ChooseLanguage(string lang) => lang == En
        ? "Choose the bot language:"
        : "Выберите язык бота:";

    public static string LanguageChanged(string lang) => lang == En
        ? "🇬🇧 Bot language: English."
        : "🇷🇺 Язык бота: русский.";

    public static string LinkExpired(string lang) => lang == En
        ? "⚠️ This link is no longer valid. Get a new one in TrackFlow and open it again."
        : "⚠️ Ссылка больше не действует. Получите новую в TrackFlow и откройте её снова.";

    public static string AlreadyLinked(string lang) => lang == En
        ? "This TrackFlow account is already linked to Telegram."
        : "Этот аккаунт TrackFlow уже привязан к Telegram.";

    public static InlineKeyboardMarkup LanguageButtons(string screen) => new(new[]
    {
        InlineKeyboardButton.WithCallbackData("🇷🇺 Русский", $"{CallbackPrefix}{Ru}:{screen}"),
        InlineKeyboardButton.WithCallbackData("🇬🇧 English", $"{CallbackPrefix}{En}:{screen}"),
    });

    /// <summary>Parses "lang:ru:help"; null for anything else.</summary>
    public static (string Lang, string Screen)? ParseCallback(string data)
    {
        var parts = data.Split(':');
        if (parts.Length != 3 || parts[0] + ":" != CallbackPrefix || parts[1] is not (Ru or En)
            || parts[2] is not (LinkedScreen or HelpScreen or LanguageScreen))
            return null;
        return (parts[1], parts[2]);
    }

    public static async Task SetCommands(ITelegramBotClient bot, CancellationToken ct)
    {
        await bot.SetMyCommands(
        [
            new BotCommand { Command = "help", Description = "Help" },
            new BotCommand { Command = "language", Description = "Change the language" },
        ], cancellationToken: ct);
        await bot.SetMyCommands(
        [
            new BotCommand { Command = "help", Description = "Справка" },
            new BotCommand { Command = "language", Description = "Сменить язык" },
        ], languageCode: Ru, cancellationToken: ct);
    }
}
