using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using music_time_manager.API.DTOs;
using music_time_manager.API.Extensions;
using music_time_manager.Application.Services;
using music_time_manager.Core.Models;

namespace music_time_manager.API.Controllers;

[ApiController]
[Route("groups")]
[Authorize]
[EnableRateLimiting("per-user")]
public class GroupController : ControllerBase
{
    private readonly IGroupService _groupService;
    private readonly IFailureHandler _failureHandler;

    public GroupController(IGroupService groupService, IFailureHandler failureHandler)
    {
        _groupService = groupService;
        _failureHandler = failureHandler;
    }

    private Guid ActorId => User.GetUserId()!.Value;

    [HttpGet]
    public async Task<ActionResult<List<GroupResponse>>> GetMine(CancellationToken ct)
    {
        var result = await _groupService.GetMine(ActorId, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        return Ok(result.Value!.Select(ToResponse).ToList());
    }

    [HttpPost]
    public async Task<ActionResult<GroupResponse>> Create([FromBody] GroupNameRequest request, CancellationToken ct)
    {
        var result = await _groupService.Create(request.Name, ActorId, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        return Ok(ToResponse(result.Value!));
    }

    [HttpGet("{groupId:guid}")]
    public async Task<ActionResult<GroupResponse>> Get(Guid groupId, CancellationToken ct)
    {
        var result = await _groupService.Get(groupId, ActorId, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        return Ok(ToResponse(result.Value!));
    }

    [HttpPatch("{groupId:guid}")]
    public async Task<ActionResult> Rename(Guid groupId, [FromBody] GroupNameRequest request, CancellationToken ct)
    {
        var result = await _groupService.Rename(groupId, request.Name, ActorId, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        return Ok();
    }

    /// <summary>Owner deletes the group and everything in it.</summary>
    [HttpDelete("{groupId:guid}")]
    public async Task<ActionResult> Delete(Guid groupId, CancellationToken ct)
    {
        var result = await _groupService.Delete(groupId, ActorId, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        return Ok();
    }

    /// <summary>Any member uploads or replaces the project picture (multipart field "file").</summary>
    [HttpPut("{groupId:guid}/avatar")]
    [RequestSizeLimit(1024 * 1024)]
    public async Task<ActionResult<AvatarResponse>> SetAvatar(Guid groupId, IFormFile file, CancellationToken ct)
    {
        using var buffer = new MemoryStream();
        await file.OpenReadStream().CopyToAsync(buffer, ct);
        var result = await _groupService.SetAvatar(groupId, ActorId, buffer.ToArray(), ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        return Ok(new AvatarResponse(result.Value));
    }

    [HttpDelete("{groupId:guid}/avatar")]
    public async Task<ActionResult> RemoveAvatar(Guid groupId, CancellationToken ct)
    {
        var result = await _groupService.RemoveAvatar(groupId, ActorId, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        return Ok();
    }

    /// <summary>Project picture for members. URLs carry ?v=version, so the browser may cache them for good.</summary>
    [HttpGet("{groupId:guid}/avatar")]
    [DisableRateLimiting]
    public async Task<ActionResult> GetAvatar(Guid groupId, [FromServices] music_time_manager.Core.Interfaces.IGroupRepository groups,
        CancellationToken ct)
    {
        var access = await _groupService.EnsureMember(groupId, ActorId, ct);
        if (access.IsFailure) return _failureHandler.HandleFailure(access, HttpContext);

        var avatar = await groups.GetAvatar(groupId, ct);
        if (avatar is null) return NotFound();

        Response.Headers.CacheControl = "private, max-age=31536000, immutable";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(avatar.Value.Data, avatar.Value.ContentType);
    }

    [HttpGet("{groupId:guid}/members")]
    public async Task<ActionResult<List<GroupMemberResponse>>> GetMembers(Guid groupId, CancellationToken ct)
    {
        var result = await _groupService.GetMembers(groupId, ActorId, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        return Ok(result.Value!.Select(m => new GroupMemberResponse(m.UserId, m.Username, m.Role, m.JoinedAt, m.AvatarVersion)).ToList());
    }

    /// <summary>Owner removes a member, or a member removes themselves (leave).</summary>
    [HttpDelete("{groupId:guid}/members/{userId:guid}")]
    public async Task<ActionResult> RemoveMember(Guid groupId, Guid userId, CancellationToken ct)
    {
        var result = await _groupService.RemoveMember(groupId, userId, ActorId, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        return Ok();
    }

    [HttpGet("{groupId:guid}/invites")]
    public async Task<ActionResult<List<InviteResponse>>> GetInvites(Guid groupId, CancellationToken ct)
    {
        var result = await _groupService.GetInvites(groupId, ActorId, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        return Ok(result.Value!.Select(ToResponse).ToList());
    }

    [HttpPost("{groupId:guid}/invites")]
    public async Task<ActionResult<InviteResponse>> CreateInvite(Guid groupId,
        [FromBody] CreateInviteRequest? request, CancellationToken ct)
    {
        var result = await _groupService.CreateInvite(groupId, ActorId, request?.ExpiresInDays, request?.MaxUses, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        return Ok(ToResponse(result.Value!));
    }

    [HttpDelete("{groupId:guid}/invites/{inviteId:guid}")]
    public async Task<ActionResult> RevokeInvite(Guid groupId, Guid inviteId, CancellationToken ct)
    {
        var result = await _groupService.RevokeInvite(groupId, inviteId, ActorId, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        return Ok();
    }

    [HttpPost("join")]
    [EnableRateLimiting("join")]
    public async Task<ActionResult<GroupResponse>> Join([FromBody] JoinGroupRequest request, CancellationToken ct)
    {
        var result = await _groupService.Join(request.Code, ActorId, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        return Ok(ToResponse(result.Value!));
    }

    private static GroupResponse ToResponse(GroupSummary g) => new(g.Id, g.Name, g.Role, g.MemberCount, g.CreatedAt, g.AvatarVersion);

    private static InviteResponse ToResponse(InviteCode i) =>
        new(i.Id, i.DisplayCode, i.CreatedAt, i.ExpiresAt, i.MaxUses, i.UsedCount);
}
