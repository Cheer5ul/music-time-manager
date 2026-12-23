using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Tests.Infrastructure;

namespace music_time_manager.Tests;

[Collection(ApiCollection.Name)]
public class ConsentTests(ApiFactory factory)
{
    private const string Version = "2026-12-23";
    private const string Password = ApiClientExtensions.DefaultPassword;

    /// <summary>A fresh client each time: sign-in refuses one that is already signed in.</summary>
    private Task<HttpResponseMessage> Login(string username, string? consentVersion, string password = Password) =>
        factory.CreateApiClient().PostAsJsonAsync("/auth/login", new { username, password, consentVersion });

    [Fact]
    public async Task Consent_given_at_sign_up_is_not_asked_again()
    {
        var client = factory.CreateApiClient();
        var username = ApiClientExtensions.UniqueUsername();

        var unknown = await client.PostAsJsonAsync("/auth/register", new { username, password = Password, consentVersion = "1999-01-01" });
        Assert.Equal(HttpStatusCode.BadRequest, unknown.StatusCode);
        var register = await client.PostAsJsonAsync("/auth/register", new { username, password = Password, consentVersion = Version });
        Assert.Equal(HttpStatusCode.OK, register.StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await Login(username, "")).StatusCode);
    }

    [Fact]
    public async Task Older_account_gives_consent_once_when_signing_in()
    {
        var username = await factory.CreateApiClient().RegisterAndLogin(); // no consent, like an old phone app

        var asked = await Login(username, "");
        Assert.Equal(HttpStatusCode.BadRequest, asked.StatusCode);
        Assert.Contains("User.ConsentRequired", await asked.Content.ReadAsStringAsync());
        Assert.Contains("User.FailedToLogin", await (await Login(username, "", "wrong-password")).Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.BadRequest, (await Login(username, "1999-01-01")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Login(username, null)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await Login(username, Version)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Login(username, "")).StatusCode);
    }

    [Fact]
    public async Task Data_request_reaches_the_admin_or_says_it_did_not()
    {
        var telegram = (FakeTelegramNotificationSender)factory.Services.GetRequiredService<ITelegramNotificationSender>();
        var client = factory.CreateApiClient();
        var username = await client.RegisterAndLogin(); // still pending
        Task<HttpResponseMessage> Send(string text) => client.PostAsJsonAsync("/users/me/data-request", new { text });

        Assert.Equal(HttpStatusCode.OK, (await Send("Delete my account")).StatusCode);
        Assert.Contains(telegram.AdminInbox!, m => m.Contains(username) && m.Contains("Delete my account"));
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(new string('x', 1001))).StatusCode);

        telegram.AdminInbox = null;
        try { Assert.Equal(HttpStatusCode.ServiceUnavailable, (await Send("Delete my account")).StatusCode); }
        finally { telegram.AdminInbox = []; }
    }
}
