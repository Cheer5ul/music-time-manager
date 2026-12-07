using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace music_time_manager.API.Controllers;

/// <summary>
/// "Download for Android" link. A github.com link is taken over by the GitHub app on phones that have it,
/// and its in-app tab never finishes an APK download. So this resolves the latest release to its file host
/// (release-assets.githubusercontent.com, which no app claims) and redirects there: the bytes never pass through us.
/// </summary>
[ApiController]
[Route("app")]
public class AppDownloadController : ControllerBase
{
    private const string LatestApk =
        "https://github.com/Cheer5ul/music-time-manager/releases/latest/download/trackflow.apk";

    private static readonly HttpClient Http = new(new HttpClientHandler { AllowAutoRedirect = false })
    {
        Timeout = TimeSpan.FromSeconds(15),
    };

    [AllowAnonymous]
    [HttpGet("android.apk")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> Android(CancellationToken ct)
    {
        // latest/download → releases/download/android-vN → signed file URL (lives about an hour, so resolve per request).
        var url = new Uri(LatestApk);
        for (var hop = 0; hop < 5 && url.Host.EndsWith("github.com", StringComparison.OrdinalIgnoreCase); hop++)
        {
            using var response = await Http.SendAsync(new HttpRequestMessage(HttpMethod.Head, url), ct);
            if (response.Headers.Location is not { } next) break;
            url = next.IsAbsoluteUri ? next : new Uri(url, next);
        }

        return url.Host.EndsWith("githubusercontent.com", StringComparison.OrdinalIgnoreCase)
            ? Redirect(url.ToString())
            : StatusCode(StatusCodes.Status502BadGateway);
    }
}
