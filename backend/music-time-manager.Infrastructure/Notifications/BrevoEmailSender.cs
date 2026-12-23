using System.Net.Http.Json;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using music_time_manager.Application.Interfaces.Services;

namespace music_time_manager.Infrastructure.Notifications;

/// <summary>Settings section "Email" (env: Email__ApiKey, Email__From).</summary>
public class EmailOptions
{
    public string ApiKey { get; init; } = string.Empty;
    /// <summary>Sender address verified in Brevo.</summary>
    public string From { get; init; } = string.Empty;
}

/// <summary>Sends through Brevo's HTTP API: Render's free plan blocks the SMTP ports.</summary>
public class BrevoEmailSender(HttpClient http, IOptions<EmailOptions> options, IHostEnvironment environment,
    ILogger<BrevoEmailSender> logger) : IEmailSender
{
    public async Task<bool> Send(string to, string subject, string text)
    {
        var settings = options.Value;
        if (string.IsNullOrWhiteSpace(settings.ApiKey) || string.IsNullOrWhiteSpace(settings.From))
        {
            // Local runs have no mail provider: the code is read from the console instead.
            if (environment.IsDevelopment() || environment.IsEnvironment("Local"))
            {
                logger.LogInformation("Email to {To}: {Subject}\n{Text}", to, subject, text);
                return true;
            }
            logger.LogError("Email is not configured: set Email__ApiKey and Email__From");
            return false;
        }

        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.brevo.com/v3/smtp/email");
            request.Headers.Add("api-key", settings.ApiKey);
            request.Content = JsonContent.Create(new
            {
                sender = new { name = "TrackFlow", email = settings.From },
                to = new[] { new { email = to } },
                subject,
                textContent = text,
            });
            using var response = await http.SendAsync(request);
            if (response.IsSuccessStatusCode) return true;

            logger.LogError("Brevo refused the email: {Status} {Body}", (int)response.StatusCode,
                await response.Content.ReadAsStringAsync());
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Failed to send an email");
        }
        return false;
    }
}
