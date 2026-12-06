using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using music_time_manager.API.Authorization;
using music_time_manager.API.Extensions;
using music_time_manager.Application.Services;
using music_time_manager.Core.Models;

namespace music_time_manager.API.Controllers;

public record CreatePostRequest(string? Text, List<FeedMediaUpload>? Media);
public record FeedCommentRequest(string? Text);

/// <summary>Site-wide feed: posts with photos, videos and music, likes and comments. Every approved user takes part.</summary>
[ApiController]
[Route("feed")]
[Authorize]
[EnableRateLimiting("per-user")]
public class FeedController(IFeedService feed, UserAccessCache access, IFailureHandler failureHandler)
    : ControllerBase
{
    /// <summary>Newest first; pass the previous page's nextBefore to read further.</summary>
    [HttpGet]
    public async Task<ActionResult<FeedPage>> GetPage([FromQuery] DateTime? before, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Ok(await feed.GetPage(before?.ToUniversalTime(), userId, ct));
    }

    [HttpGet("posts/{postId:guid}")]
    public async Task<ActionResult<FeedPost>> GetPost(Guid postId, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await feed.GetPost(postId, userId, ct));
    }

    /// <summary>Text-only posts appear at once; with attachments, PUT each to its URL, then call publish.</summary>
    [HttpPost("posts")]
    public async Task<ActionResult<CreatedPost>> Create([FromBody] CreatePostRequest request, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await feed.CreatePost(request.Text, request.Media, userId, ct));
    }

    [HttpPost("posts/{postId:guid}/publish")]
    public async Task<ActionResult> Publish(Guid postId, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await feed.Publish(postId, userId, ct));
    }

    [HttpDelete("posts/{postId:guid}")]
    public async Task<ActionResult> Delete(Guid postId, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await feed.DeletePost(postId, userId, await IsSiteAdmin(userId, ct), ct));
    }

    [HttpPut("posts/{postId:guid}/like")]
    public Task<ActionResult> Like(Guid postId, CancellationToken ct) => SetLike(postId, true, ct);

    [HttpDelete("posts/{postId:guid}/like")]
    public Task<ActionResult> Unlike(Guid postId, CancellationToken ct) => SetLike(postId, false, ct);

    private async Task<ActionResult> SetLike(Guid postId, bool liked, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await feed.SetLike(postId, userId, liked, ct));
    }

    [HttpGet("posts/{postId:guid}/comments")]
    public async Task<ActionResult<List<FeedComment>>> GetComments(Guid postId, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await feed.GetComments(postId, userId, ct));
    }

    [HttpPost("posts/{postId:guid}/comments")]
    public async Task<ActionResult<CreatedResponse>> AddComment(Guid postId, [FromBody] FeedCommentRequest request,
        CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        var result = await feed.AddComment(postId, request.Text, userId, ct);
        return result.IsFailure ? failureHandler.HandleFailure(result, HttpContext) : Ok(new CreatedResponse(result.Value));
    }

    [HttpDelete("posts/{postId:guid}/comments/{commentId:guid}")]
    public async Task<ActionResult> DeleteComment(Guid postId, Guid commentId, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await feed.DeleteComment(postId, commentId, userId, await IsSiteAdmin(userId, ct), ct));
    }

    private async Task<bool> IsSiteAdmin(Guid userId, CancellationToken ct) =>
        (await access.Get(userId, ct))?.IsSiteAdmin == true;

    private ActionResult Respond(Core.Result.Result result) =>
        result.IsFailure ? failureHandler.HandleFailure(result, HttpContext) : Ok();

    private ActionResult Respond<T>(Core.Result.ResultT<T> result) =>
        result.IsFailure ? failureHandler.HandleFailure(result, HttpContext) : Ok(result.Value);
}
