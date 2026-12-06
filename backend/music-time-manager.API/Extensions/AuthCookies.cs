using music_time_manager.Application.Services;

namespace music_time_manager.API.Extensions;

/// <summary>Session cookies: a short access JWT for every request and a long refresh token sent only to /auth.</summary>
public static class AuthCookies
{
    public const string Access = "access_token";
    public const string Refresh = "refresh_token";
    private const string RefreshPath = "/auth";

    public static void Write(HttpResponse response, AuthTokens tokens, int accessHours)
    {
        response.Cookies.Append(Access, tokens.AccessToken, Options(DateTimeOffset.UtcNow.AddHours(accessHours)));
        response.Cookies.Append(Refresh, tokens.RefreshToken, Options(tokens.RefreshExpiresAt, RefreshPath));
    }

    public static void Clear(HttpResponse response)
    {
        response.Cookies.Delete(Access, Options(null));
        response.Cookies.Delete(Refresh, Options(null, RefreshPath));
    }

    private static CookieOptions Options(DateTimeOffset? expires, string path = "/") => new()
    {
        HttpOnly = true,
        Secure = true,
        SameSite = SameSiteMode.None,
        Path = path,
        Expires = expires,
    };
}
