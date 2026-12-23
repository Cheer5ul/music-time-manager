using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using music_time_manager.Core.Models;
using music_time_manager.Persistence;
using music_time_manager.Tests.Infrastructure;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Tests;

[Collection(ApiCollection.Name)]
public class EmailTests(ApiFactory factory)
{
    private const string Password = ApiClientExtensions.DefaultPassword;
    private const string NewPassword = "another-password-456";
    private record Me(string? Email);

    private static string UniqueEmail() => $"{Guid.NewGuid():N}@example.com";

    private async Task<string> RequestCode(string email, string path = "/auth/email/code")
    {
        var response = await factory.CreateApiClient().PostAsJsonAsync(path, new { email });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return factory.Emails.CodeFor(email);
    }

    private static string Wrong(string code) => code == "000000" ? "111111" : "000000";

    private static async Task AssertError(string code, HttpResponseMessage response)
    {
        Assert.False(response.IsSuccessStatusCode);
        Assert.Contains($"\"{code}\"", await response.Content.ReadAsStringAsync());
    }

    private async Task<(HttpClient Client, string Email)> ClientWithEmail()
    {
        var client = await factory.CreateApprovedClient();
        var email = UniqueEmail();
        var set = await client.PutAsJsonAsync("/users/me/email", new { email, code = await RequestCode(email) });
        Assert.Equal(HttpStatusCode.OK, set.StatusCode);
        return (client, email);
    }

    /// <summary>Moves the last send into the past, so the next code may be asked for.</summary>
    private async Task SkipResendDelay(string email)
    {
        using var scope = factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<MusicTimeManagerDbContext>().EmailCodes.Where(c => c.Email == email)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.SentAt, DateTime.UtcNow.AddMinutes(-2)));
    }

    [Fact]
    public async Task Sign_up_with_email_needs_the_code_and_a_taken_username_does_not_burn_it()
    {
        var client = factory.CreateApiClient();
        var taken = await factory.CreateApiClient().RegisterAndLogin();
        var username = ApiClientExtensions.UniqueUsername();
        var email = UniqueEmail();
        var code = await RequestCode(email);
        Task<HttpResponseMessage> Register(string name, string? emailCode) =>
            client.PostAsJsonAsync("/auth/register", new { username = name, password = Password, email = email.ToUpper(), emailCode });

        await AssertError("Email.WrongCode", await Register(username, null));
        await AssertError("Email.WrongCode", await Register(username, Wrong(code)));
        await AssertError("User.UsernameAlreadyUsed", await Register(taken, code));
        Assert.Equal(HttpStatusCode.OK, (await Register(username, code)).StatusCode);

        await client.PostAsJsonAsync("/auth/login", new { username, password = Password });
        Assert.Equal(email, (await client.GetFromJsonAsync<Me>("/auth/me"))!.Email);
    }

    [Fact]
    public async Task Existing_user_attaches_email_and_replacing_it_needs_the_password()
    {
        var (client, _) = await ClientWithEmail();
        var next = UniqueEmail();
        var code = await RequestCode(next);

        await AssertError("User.IncorrectCurrentPassword",
            await client.PutAsJsonAsync("/users/me/email", new { email = next, code }));
        Assert.Equal(HttpStatusCode.OK,
            (await client.PutAsJsonAsync("/users/me/email", new { email = next, code, currentPassword = Password })).StatusCode);
        Assert.Equal(next, (await client.GetFromJsonAsync<Me>("/auth/me"))!.Email);
    }

    [Fact]
    public async Task One_email_serves_one_account_only()
    {
        var (_, email) = await ClientWithEmail();
        var other = await factory.CreateApprovedClient();

        await AssertError("Email.AlreadyUsed",
            await other.PutAsJsonAsync("/users/me/email", new { email, code = await RequestCode(email) }));
    }

    [Fact]
    public async Task Reset_sets_the_password_once_and_signs_out_everywhere()
    {
        var (client, email) = await ClientWithEmail();
        var username = (await client.GetMe()).Username;
        var code = await RequestCode(email, "/auth/password/forgot");
        Assert.Contains(username, factory.Emails.LastText[email]);
        var anonymous = factory.CreateApiClient();
        Task<HttpResponseMessage> Reset(string password) =>
            anonymous.PostAsJsonAsync("/auth/password/reset", new { email, code, newPassword = password });

        await AssertError("User.InvalidPassword", await Reset("short"));
        Assert.Equal(HttpStatusCode.OK, (await Reset(NewPassword)).StatusCode);
        await AssertError("Email.WrongCode", await Reset("third-password-789"));

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostAsync("/auth/refresh", null)).StatusCode);
        Assert.False((await anonymous.PostAsJsonAsync("/auth/login", new { username, password = Password })).IsSuccessStatusCode);
        Assert.True((await anonymous.PostAsJsonAsync("/auth/login", new { username, password = NewPassword })).IsSuccessStatusCode);
    }

    [Fact]
    public async Task Confirmation_code_cannot_reset_a_password()
    {
        var (_, email) = await ClientWithEmail();
        var code = await RequestCode(email);

        await AssertError("Email.WrongCode", await factory.CreateApiClient()
            .PostAsJsonAsync("/auth/password/reset", new { email, code, newPassword = NewPassword }));
    }

    [Fact]
    public async Task Forgot_password_looks_the_same_for_unknown_email_but_sends_nothing()
    {
        var email = UniqueEmail();
        var client = factory.CreateApiClient();

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync("/auth/password/forgot", new { email })).StatusCode);
        Assert.False(factory.Emails.LastText.ContainsKey(email));
    }

    [Fact]
    public async Task Code_dies_after_too_many_guesses_or_when_expired()
    {
        var client = await factory.CreateApprovedClient();
        var guessed = UniqueEmail();
        var code = await RequestCode(guessed);
        for (var i = 0; i < EmailRules.MAX_CODE_ATTEMPTS; i++)
            await client.PutAsJsonAsync("/users/me/email", new { email = guessed, code = Wrong(code) });
        await AssertError("Email.WrongCode", await client.PutAsJsonAsync("/users/me/email", new { email = guessed, code }));

        var late = UniqueEmail();
        var lateCode = await RequestCode(late);
        using (var scope = factory.Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<MusicTimeManagerDbContext>().EmailCodes.Where(c => c.Email == late)
                .ExecuteUpdateAsync(s => s.SetProperty(c => c.ExpiresAt, DateTime.UtcNow.AddSeconds(-1)));
        await AssertError("Email.WrongCode", await client.PutAsJsonAsync("/users/me/email", new { email = late, code = lateCode }));
    }

    [Fact]
    public async Task Codes_are_limited_per_minute_and_per_day()
    {
        var client = factory.CreateApiClient();
        var email = UniqueEmail();
        await RequestCode(email);
        await AssertError("Email.CodeRecentlySent", await client.PostAsJsonAsync("/auth/email/code", new { email }));

        for (var i = 1; i < EmailRules.MAX_CODES_PER_DAY; i++)
        {
            await SkipResendDelay(email);
            await RequestCode(email);
        }
        await SkipResendDelay(email);
        await AssertError("Email.CodeRecentlySent", await client.PostAsJsonAsync("/auth/email/code", new { email }));
    }

    [Fact]
    public async Task Failed_delivery_is_reported_and_may_be_retried_at_once()
    {
        var client = factory.CreateApiClient();
        var email = $"broken-{UniqueEmail()}";

        await AssertError("Email.SendFailed", await client.PostAsJsonAsync("/auth/email/code", new { email }));
        await AssertError("Email.SendFailed", await client.PostAsJsonAsync("/auth/email/code", new { email }));
    }

    [Fact]
    public async Task Email_limit_counts_an_ipv6_network_as_one_visitor()
    {
        await using var limited = factory.WithWebHostBuilder(b => b.UseSetting("RateLimiting:Enabled", "true"));
        var client = limited.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
        async Task<HttpStatusCode> Send(string ip)
        {
            var request = new HttpRequestMessage(HttpMethod.Post, "/auth/email/code")
                { Content = JsonContent.Create(new { email = UniqueEmail() }) };
            request.Headers.Add("X-Requested-With", "XMLHttpRequest");
            request.Headers.Add("CF-Connecting-IP", ip);
            return (await client.SendAsync(request)).StatusCode;
        }

        for (var i = 1; i <= 10; i++) Assert.Equal(HttpStatusCode.OK, await Send($"2001:db8:1:2::{i}"));
        Assert.Equal(HttpStatusCode.TooManyRequests, await Send("2001:db8:1:2::99"));
        Assert.Equal(HttpStatusCode.OK, await Send("2001:db8:1:3::1"));
    }

    [Theory]
    [InlineData(" Me@Example.COM ", "me@example.com")]
    [InlineData("Me <me@example.com>", null)]
    [InlineData("me@localhost", null)]
    [InlineData("me", null)]
    [InlineData("", null)]
    public void Email_is_normalized(string input, string? expected) => Assert.Equal(expected, EmailRules.Normalize(input));
}
