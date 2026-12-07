using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using music_time_manager.API.Authorization;
using music_time_manager.API.Extensions;
using music_time_manager.Application.Services;
using music_time_manager.Core.Models;
using music_time_manager.Core.Result;

namespace music_time_manager.API.Controllers;

public record OfferRequest(Guid ToUserId);

/// <summary>"I can't do this task": drop it for anyone in the project to take, or hand it to one member.</summary>
[ApiController]
[Route("groups/{groupId:guid}")]
[GroupMember]
[Authorize]
[EnableRateLimiting("per-user")]
[music_time_manager.API.Events.TaskEvents]
public class TaskHandoffController(ITaskHandoffService handoffs, IFailureHandler failureHandler) : ControllerBase
{
    [HttpGet("tasks/{taskId:guid}/handoffs")]
    public async Task<ActionResult<List<TaskHandoffRow>>> History(Guid groupId, Guid taskId, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        var result = await handoffs.GetHistory(groupId, taskId, userId, ct);
        return result.IsFailure ? failureHandler.HandleFailure(result, HttpContext) : Ok(result.Value);
    }

    [HttpPost("tasks/{taskId:guid}/handoffs/drop")]
    public Task<ActionResult> Drop(Guid groupId, Guid taskId, CancellationToken ct) =>
        Run(userId => handoffs.Drop(groupId, taskId, userId, ct));

    [HttpPost("tasks/{taskId:guid}/handoffs")]
    public Task<ActionResult> Offer(Guid groupId, Guid taskId, [FromBody] OfferRequest request, CancellationToken ct) =>
        Run(userId => handoffs.Offer(groupId, taskId, userId, request.ToUserId, ct));

    [HttpPost("handoffs/{id:guid}/accept")]
    public Task<ActionResult> Accept(Guid groupId, Guid id, CancellationToken ct) =>
        Run(userId => handoffs.Answer(groupId, id, userId, true, ct));

    [HttpPost("handoffs/{id:guid}/decline")]
    public Task<ActionResult> Decline(Guid groupId, Guid id, CancellationToken ct) =>
        Run(userId => handoffs.Answer(groupId, id, userId, false, ct));

    [HttpPost("handoffs/{id:guid}/cancel")]
    public Task<ActionResult> Cancel(Guid groupId, Guid id, CancellationToken ct) =>
        Run(userId => handoffs.Cancel(groupId, id, userId, ct));

    [HttpPost("handoffs/{id:guid}/take")]
    public Task<ActionResult> Take(Guid groupId, Guid id, CancellationToken ct) =>
        Run(userId => handoffs.Take(groupId, id, userId, ct));

    private async Task<ActionResult> Run(Func<Guid, Task<Result>> action)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        var result = await action(userId);
        return result.IsFailure ? failureHandler.HandleFailure(result, HttpContext) : Ok();
    }
}

/// <summary>The caller's notifications: task handoffs addressed to them or answering theirs.</summary>
[ApiController]
[Route("me/notifications")]
[Authorize]
[EnableRateLimiting("per-user")]
public class MyNotificationsController(ITaskHandoffService handoffs) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<Notifications>> Get(CancellationToken ct) =>
        User.GetUserId() is { } userId ? Ok(await handoffs.GetNotifications(userId, ct)) : Unauthorized();

    [HttpPost("seen")]
    public async Task<ActionResult> Seen(CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        await handoffs.MarkSeen(userId, ct);
        return Ok();
    }
}
