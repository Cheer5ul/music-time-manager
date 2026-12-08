using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using music_time_manager.API.Authorization;
using music_time_manager.API.Events;
using music_time_manager.API.Extensions;
using music_time_manager.Application.Services;
using music_time_manager.Core.Models;

namespace music_time_manager.API.Controllers;

public record BeatDetailsRequest(string Title, int? Bpm, string? Key, string? Comment = null, bool Rework = false);
public record ShareBeatRequest(string? Text);
public record BeatCommentRequest(string? Text);

/// <summary>Free beats of a project: upload, listen, take one for a track, share it to the feed.</summary>
[ApiController]
[Route("groups/{groupId:guid}/beats")]
[Authorize]
[GroupMember]
[TaskEvents]
[EnableRateLimiting("per-user")]
public class BeatsController(IBeatService beats, IFailureHandler failureHandler) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<Beat>>> GetAll(Guid groupId, CancellationToken ct) =>
        Respond(await beats.GetBeats(groupId, ct));

    /// <summary>Step 1 of an upload: a pending beat and a signed URL the browser PUTs the file to.</summary>
    [HttpPost]
    public async Task<ActionResult<BeatTicket>> Add(Guid groupId, [FromBody] BeatUpload request, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await beats.AddBeat(groupId, request, userId, ct));
    }

    /// <summary>Step 2: the file is in storage; check it and list the beat.</summary>
    [HttpPost("{beatId:guid}/complete")]
    public async Task<ActionResult> Complete(Guid groupId, Guid beatId, [FromBody] CompleteUploadRequest request,
        CancellationToken ct) =>
        Respond(await beats.CompleteUpload(groupId, beatId, request.DurationSeconds, request.Peaks, ct));

    [HttpPatch("{beatId:guid}")]
    public async Task<ActionResult> Update(Guid groupId, Guid beatId, [FromBody] BeatDetailsRequest request,
        CancellationToken ct) =>
        Respond(await beats.UpdateBeat(groupId, beatId, request.Title, request.Bpm, request.Key, request.Comment,
            request.Rework, ct));

    [HttpDelete("{beatId:guid}")]
    public async Task<ActionResult> Delete(Guid groupId, Guid beatId, CancellationToken ct) =>
        Respond(await beats.DeleteBeat(groupId, beatId, ct));

    [HttpPut("{beatId:guid}/take")]
    public async Task<ActionResult> Take(Guid groupId, Guid beatId, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await beats.Take(groupId, beatId, userId, ct));
    }

    [HttpDelete("{beatId:guid}/take")]
    public async Task<ActionResult> Free(Guid groupId, Guid beatId, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await beats.Free(groupId, beatId, userId, ct));
    }

    [HttpGet("{beatId:guid}/playback")]
    public async Task<ActionResult<PlaybackInfo>> Playback(Guid groupId, Guid beatId, CancellationToken ct) =>
        Respond(await beats.GetPlayback(groupId, beatId, ct));

    /// <summary>Publishes the beat as a post in the site-wide feed; answers the new post's id.</summary>
    [HttpPost("{beatId:guid}/share")]
    public async Task<ActionResult<CreatedResponse>> Share(Guid groupId, Guid beatId,
        [FromBody] ShareBeatRequest request, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        var result = await beats.ShareToFeed(groupId, beatId, request.Text, userId, ct);
        return result.IsFailure ? failureHandler.HandleFailure(result, HttpContext) : Ok(new CreatedResponse(result.Value));
    }

    [HttpGet("{beatId:guid}/comments")]
    public async Task<ActionResult<List<BeatComment>>> GetComments(Guid groupId, Guid beatId, CancellationToken ct) =>
        Respond(await beats.GetComments(groupId, beatId, ct));

    [HttpPost("{beatId:guid}/comments")]
    public async Task<ActionResult<CreatedResponse>> AddComment(Guid groupId, Guid beatId,
        [FromBody] BeatCommentRequest request, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        var result = await beats.AddComment(groupId, beatId, request.Text, userId, ct);
        return result.IsFailure ? failureHandler.HandleFailure(result, HttpContext) : Ok(new CreatedResponse(result.Value));
    }

    [HttpDelete("{beatId:guid}/comments/{commentId:guid}")]
    public async Task<ActionResult> DeleteComment(Guid groupId, Guid beatId, Guid commentId, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await beats.DeleteComment(groupId, beatId, commentId, userId, ct));
    }

    private ActionResult Respond(Core.Result.Result result) =>
        result.IsFailure ? failureHandler.HandleFailure(result, HttpContext) : Ok();

    private ActionResult Respond<T>(Core.Result.ResultT<T> result) =>
        result.IsFailure ? failureHandler.HandleFailure(result, HttpContext) : Ok(result.Value);
}
