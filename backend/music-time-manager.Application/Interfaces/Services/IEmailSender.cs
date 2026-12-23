namespace music_time_manager.Application.Interfaces.Services;

public interface IEmailSender
{
    /// <summary>False if the email was not accepted for delivery; never throws.</summary>
    Task<bool> Send(string to, string subject, string text);
}
