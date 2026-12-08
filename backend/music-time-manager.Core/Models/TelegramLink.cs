using music_time_manager.Core.Result;

namespace music_time_manager.Core.Models;

public class TelegramLink
{
    public Guid UserId { get; private set; }
    public long ChatId { get; private set; }
    /// <summary>Bot language: "ru" or "en".</summary>
    public string Language { get; private set; }

    private TelegramLink(Guid userId, long chatId, string language)
    {
        UserId = userId;
        ChatId = chatId;
        Language = language;
    }

    public static ResultT<TelegramLink> Create(Guid userId, long chatId, string language)
    {
        var telegramLink = new TelegramLink(userId, chatId, language);
        
        return ResultT<TelegramLink>.Success(telegramLink);
    }

    public static TelegramLink Reconstitute(Guid userId, long chatId, string language)
    {
        return new TelegramLink(userId, chatId, language);
    }
}