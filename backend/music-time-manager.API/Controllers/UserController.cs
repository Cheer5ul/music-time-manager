using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using music_time_manager.Infrastructure.Options;
using music_time_manager.API.Authorization;
using music_time_manager.API.DTOs;
using music_time_manager.API.Extensions;
using music_time_manager.Application.DTOs;
using music_time_manager.Application.Services;

namespace music_time_manager.API.Controllers;

[ApiController]
[Route("users")]
public class UserController : ControllerBase
{
    private readonly IUserService _userService;
    private readonly IFailureHandler _failureHandler;

    public UserController(IUserService userService,
        IFailureHandler failureHandler)
    {
        _userService = userService;
        _failureHandler = failureHandler;
    }

    /// <summary>Upload or replace your avatar (multipart field "file").</summary>
    [Authorize]
    [HttpPut("me/avatar")]
    [EnableRateLimiting("per-user")]
    [RequestSizeLimit(1024 * 1024)]
    public async Task<ActionResult<AvatarResponse>> SetAvatar(IFormFile file, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (userId is null) return Unauthorized();

        using var buffer = new MemoryStream();
        await file.OpenReadStream().CopyToAsync(buffer, ct);
        var result = await _userService.SetAvatar(userId.Value, buffer.ToArray(), ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);

        return Ok(new AvatarResponse(result.Value));
    }

    [Authorize]
    [HttpDelete("me/avatar")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> RemoveAvatar([FromServices] music_time_manager.Persistence.Repositories.IUserRepository users,
        CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (userId is null) return Unauthorized();
        await users.RemoveAvatar(userId.Value, ct);
        return Ok();
    }

    /// <summary>Marks the intro tour finished (PUT) or brings it back (DELETE).</summary>
    [Authorize]
    [HttpPut("me/onboarding")]
    [HttpDelete("me/onboarding")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> SetOnboarding([FromServices] music_time_manager.Persistence.Repositories.IUserRepository users,
        CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (userId is null) return Unauthorized();
        var done = HttpMethods.IsPut(Request.Method) ? DateTime.UtcNow : (DateTime?)null;
        await users.SetOnboardingDone(userId.Value, done, ct);
        return Ok();
    }

    /// <summary>Avatar image. URLs carry ?v=version, so the browser may cache them for good.</summary>
    [Authorize]
    [HttpGet("{id:guid}/avatar")]
    public async Task<ActionResult> GetAvatar(Guid id,
        [FromServices] music_time_manager.Persistence.Repositories.IUserRepository users, CancellationToken ct)
    {
        var avatar = await users.GetAvatar(id, ct);
        if (avatar is null) return NotFound();

        Response.Headers.CacheControl = "private, max-age=31536000, immutable";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(avatar.Value.Data, avatar.Value.ContentType);
    }

    [Authorize]
    [HttpGet("{id:guid}")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult<UserResponse>> GetById(Guid id, CancellationToken ct)
    {
        var result = await _userService.GetById(id, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);

        var response = new UserResponse(result.Value!.UserName);

        return Ok(response);
    }


    [Authorize]
    [GroupMember]
    [HttpGet("/groups/{groupId:guid}/members/{userId:guid}/stats")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult<UserStatsResponse>> GetStats(Guid groupId, Guid userId, CancellationToken ct)
    {
        var result = await _userService.GetStats(groupId, userId, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);

        var response = new UserStatsResponse(result.Value!.CompletedCount,
            result.Value!.MissedCound);

        return Ok(response);
    }

    [Authorize]
    [HttpPatch("{id:guid}/username")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> UpdateUsername([FromBody] UpdateUsernameRequest request,
        CancellationToken ct)
    {
        var userId = User.GetUserId();
        if(userId is null) return Unauthorized();

        var result = await _userService.UpdateUsername(userId.Value, request.NewUsername, ct);
        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);

        return Ok();
    }

    /// <summary>Attaches or replaces the email, given the code sent to it.</summary>
    [Authorize]
    [HttpPut("me/email")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> SetEmail([FromBody] SetEmailRequest request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (userId is null) return Unauthorized();

        var result = await _userService.SetEmail(userId.Value, request.Email, request.Code, request.CurrentPassword, ct);
        return result.IsFailure ? _failureHandler.HandleFailure(result, HttpContext) : Ok();
    }

    /// <summary>Asks the site admin for a copy, deletion or correction of personal data.</summary>
    [Authorize(Policy = Policies.Authenticated)] // pending accounts have the same rights
    [HttpPost("me/data-request")]
    [EnableRateLimiting("email")]
    public async Task<ActionResult> SendDataRequest([FromBody] DataRequest request, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (userId is null) return Unauthorized();

        var result = await _userService.SendDataRequest(userId.Value, request.Text, ct);
        return result.IsFailure ? _failureHandler.HandleFailure(result, HttpContext) : Ok();
    }

    [Authorize]
    [HttpPatch("{id:guid}/password")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> UpdatePassword(Guid id, [FromBody] UpdatePasswordRequest request,
        [FromServices] IOptions<JwtOptions> jwtOptions, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (userId is null) return Unauthorized();

        var result = await _userService.UpdatePassword(userId.Value, request.CurrentPassword,
            request.NewPassword, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);

        // A new password signs out every other device; this one gets fresh tokens.
        var tokens = await _userService.RestartSessions(userId.Value, ct);
        if (tokens is not null) AuthCookies.Write(Response, tokens, jwtOptions.Value.ExpiresHours);
        return Ok();
    }
}