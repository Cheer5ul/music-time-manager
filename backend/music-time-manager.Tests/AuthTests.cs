using System.Net;
using System.Net.Http.Json;
using music_time_manager.Tests.Infrastructure;

namespace music_time_manager.Tests;

[Collection(ApiCollection.Name)]
public class AuthTests(ApiFactory factory)
{
    private record MeResponse(Guid Id, string Username);

    [Fact]
    public async Task Register_then_login_sets_cookie_and_me_returns_user()
    {
        var client = factory.CreateApiClient();

        var username = await client.RegisterAndLogin();

        var me = await client.GetFromJsonAsync<MeResponse>("/auth/me");
        Assert.NotNull(me);
        Assert.Equal(username, me.Username);
        Assert.NotEqual(Guid.Empty, me.Id);
    }

    [Fact]
    public async Task Register_with_taken_username_returns_conflict()
    {
        var username = ApiClientExtensions.UniqueUsername();
        await factory.CreateApiClient().RegisterAndLogin(username);

        var response = await factory.CreateApiClient().PostAsJsonAsync("/auth/register",
            new { username, password = ApiClientExtensions.DefaultPassword });

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
    }

    [Fact]
    public async Task Too_many_registrations_from_one_ip_are_blocked_but_login_still_works()
    {
        await using var limited = factory.WithWebHostBuilder(b => b
            .UseSetting("RateLimiting:Enabled", "true")
            .UseSetting("RateLimiting:RegistrationsPerIpPerDay", "2"));
        var client = limited.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions
        {
            BaseAddress = new Uri("https://localhost"),
        });
        client.DefaultRequestHeaders.Add("X-Requested-With", "XMLHttpRequest");
        Task<HttpResponseMessage> Register(string username) =>
            client.PostAsJsonAsync("/auth/register", new { username, password = ApiClientExtensions.DefaultPassword });

        var first = ApiClientExtensions.UniqueUsername();
        Assert.Equal(HttpStatusCode.OK, (await Register(first)).StatusCode);
        // A failed attempt (taken name) does not use up the allowance.
        Assert.Equal(HttpStatusCode.Conflict, (await Register(first)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Register(ApiClientExtensions.UniqueUsername())).StatusCode);

        var blocked = await Register(ApiClientExtensions.UniqueUsername());
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.True(blocked.Headers.RetryAfter?.Delta > TimeSpan.FromHours(23));
        Assert.Contains("User.TooManyRegistrations", await blocked.Content.ReadAsStringAsync());

        // Behind Cloudflare each visitor is counted by their own address, not by the shared edge.
        var other = new HttpRequestMessage(HttpMethod.Post, "/auth/register")
        {
            Content = JsonContent.Create(new { username = ApiClientExtensions.UniqueUsername(), password = ApiClientExtensions.DefaultPassword }),
        };
        other.Headers.Add("CF-Connecting-IP", "203.0.113.50");
        Assert.Equal(HttpStatusCode.OK, (await client.SendAsync(other)).StatusCode);

        var login = await client.PostAsJsonAsync("/auth/login",
            new { username = first, password = ApiClientExtensions.DefaultPassword });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
    }

    [Theory]
    [InlineData("2001:db8:1:2:aaaa::1", "2001:db8:1:2:ffff::9")]
    [InlineData("::ffff:203.0.113.7", "203.0.113.7")]
    public void Registration_limit_keys_ipv6_by_its_64_and_mapped_ipv4_as_ipv4(string a, string b) =>
        Assert.Equal(
            music_time_manager.API.Authorization.RegistrationIpGuard.Key(System.Net.IPAddress.Parse(a)),
            music_time_manager.API.Authorization.RegistrationIpGuard.Key(System.Net.IPAddress.Parse(b)));

    [Fact]
    public async Task Login_with_wrong_password_fails_and_sets_no_session()
    {
        var username = ApiClientExtensions.UniqueUsername();
        await factory.CreateApiClient().RegisterAndLogin(username);
        var client = factory.CreateApiClient();

        var login = await client.PostAsJsonAsync("/auth/login", new { username, password = "wrong-password" });

        Assert.False(login.IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Logout_ends_session()
    {
        var client = factory.CreateApiClient();
        await client.RegisterAndLogin();

        var logout = await client.PostAsync("/auth/logout", null);

        Assert.Equal(HttpStatusCode.OK, logout.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Protected_endpoint_without_session_returns_unauthorized()
    {
        var response = await factory.CreateApiClient().GetAsync("/groups");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Health_is_anonymous()
    {
        var response = await factory.CreateApiClient().GetAsync("/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }
}
