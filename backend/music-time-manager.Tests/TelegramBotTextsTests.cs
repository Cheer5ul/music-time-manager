using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Infrastructure.Notifications;

namespace music_time_manager.Tests;

public class TelegramBotTextsTests
{
    [Fact]
    public void Language_buttons_round_trip_and_reject_junk()
    {
        foreach (var row in TelegramBotTexts.LanguageButtons(TelegramBotTexts.HelpScreen).InlineKeyboard)
        foreach (var button in row)
            Assert.Equal(TelegramBotTexts.HelpScreen, TelegramBotTexts.ParseCallback(button.CallbackData!)!.Value.Screen);

        Assert.Equal(("en", "linked"), TelegramBotTexts.ParseCallback("lang:en:linked"));
        Assert.Null(TelegramBotTexts.ParseCallback("lang:de:help"));
        Assert.Null(TelegramBotTexts.ParseCallback("lang:ru:other"));
        Assert.Null(TelegramBotTexts.ParseCallback("x:ru:help"));
    }

    [Fact]
    public void Default_language_follows_telegram_client()
    {
        Assert.Equal("ru", TelegramBotTexts.FromTelegram("ru"));
        Assert.Equal("ru", TelegramBotTexts.FromTelegram("uk"));
        Assert.Equal("en", TelegramBotTexts.FromTelegram("de"));
        Assert.Equal("en", TelegramBotTexts.FromTelegram(null));
        Assert.Equal("Hi", new BotText("Привет", "Hi").For("en"));
        Assert.Equal("Привет", new BotText("Привет", "Hi").For("ru"));
    }

    [Fact]
    public void Task_messages_clip_long_titles_and_name_the_project()
    {
        Assert.Equal("Mix", BotText.Clip("  Mix "));
        var clipped = BotText.Clip(new string('a', 200));
        Assert.Equal(BotText.TitleMax, clipped.Length);
        Assert.EndsWith("…", clipped);
        // An emoji on the cut is dropped whole, never split into a broken half.
        Assert.Equal("ab…", BotText.Clip("ab😀cd", 4));

        var text = new BotText("Задание", "Task");
        Assert.Equal("📁 Beat Lab\nTask", text.InProject("Beat Lab").For("en"));
        Assert.Same(text, text.InProject(null));
    }
}
