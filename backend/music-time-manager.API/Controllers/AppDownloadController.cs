using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace music_time_manager.API.Controllers;

/// <summary>
/// Serves the latest Android APK from this domain. A github.com link is taken over by the GitHub app on phones
/// that have it, and its in-app tab never finishes an APK download.
/// </summary>
[ApiController]
[Route("app")]
public class AppDownloadController : ControllerBase
{
    private const string LatestApk =
        "https://github.com/Cheer5ul/music-time-manager/releases/latest/download/trackflow.apk";

    private static readonly HttpClient Http = new();

    [AllowAnonymous]
    [HttpGet("android.apk")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> Android(CancellationToken ct)
    {
        var upstream = await Http.GetAsync(LatestApk, HttpCompletionOption.ResponseHeadersRead, ct);
        HttpContext.Response.RegisterForDispose(upstream);
        if (!upstream.IsSuccessStatusCode) return StatusCode(StatusCodes.Status502BadGateway);

        // Lets the browser show real progress instead of an endless spinner.
        Response.ContentLength = upstream.Content.Headers.ContentLength;
        return File(await upstream.Content.ReadAsStreamAsync(ct), "application/vnd.android.package-archive", "trackflow.apk");
    }
}
