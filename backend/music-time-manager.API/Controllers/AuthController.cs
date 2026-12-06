using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Options;
using music_time_manager.API.Authorization;
using music_time_manager.API.DTOs;
using music_time_manager.API.Extensions;
using music_time_manager.Application.DTOs;
using music_time_manager.Application.Services;
using music_time_manager.Infrastructure.Options;

namespace music_time_manager.API.Controllers;

[ApiController]
[Route("auth")]
public class AuthController : ControllerBase
{
    private readonly IUserService _userService;
    private readonly IFailureHandler _failureHandler;
    private readonly JwtOptions  _jwtOptions;

    public AuthController(IUserService userService,
        IFailureHandler failureHandler,
        IOptions<JwtOptions> jwtOptions)
    {
        _userService = userService;
        _failureHandler = failureHandler;
        _jwtOptions = jwtOptions.Value;
    }

    [HttpPost("register")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [DenyIfAuthenticated]
    public async Task<ActionResult> Register([FromBody] RegisterUserRequest registerUserRequest,
        [FromServices] RegistrationIpGuard ipGuard,
        CancellationToken ct)
    {
        // Real client IP: UseForwardedHeaders takes the last X-Forwarded-For hop, the one the hosting proxy appends.
        var ip = HttpContext.Connection.RemoteIpAddress;
        if (ipGuard.BlockedFor(ip) is { } wait)
        {
            Response.Headers.RetryAfter = ((int)Math.Ceiling(wait.TotalSeconds)).ToString();
            return Problem(
                statusCode: StatusCodes.Status429TooManyRequests,
                title: "Too many accounts",
                detail: "Too many accounts were created from this network today. Try again tomorrow.",
                type: "User.TooManyRegistrations");
        }

        var result = await _userService.Create(
            registerUserRequest.Username
            , registerUserRequest.Password,
            ct);

        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);

        ipGuard.Record(ip);

        return Ok();
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [DenyIfAuthenticated]
    public async Task<ActionResult> Login([FromBody] LoginUserRequest loginUserRequest,
        CancellationToken ct)
    {
        var result = await _userService.Login(loginUserRequest.Username, loginUserRequest.Password, ct);

        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);

        var token = result.Value!;

        HttpContext.Response.Cookies.Append("access_token", token, new CookieOptions()
        {
            HttpOnly = true,
            Secure = true,
            SameSite = SameSiteMode.None,
            Expires = DateTimeOffset.UtcNow.AddHours(_jwtOptions.ExpiresHours)
        });

        return Ok();
    }

    [HttpPost("logout")]
    [Authorize(Policy = Policies.Authenticated)]
    [EnableRateLimiting("per-user")]
    public ActionResult Logout()
    {
        HttpContext.Response.Cookies.Delete("access_token");
        return Ok();
    }

    [HttpGet("me")]
    [Authorize(Policy = Policies.Authenticated)]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult<MeResponse>> Me(CancellationToken ct)
    {
        var userId = User.GetUserId();
        if(userId is null) return Unauthorized();

        var result = await _userService.GetById(userId.Value, ct);
        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);

        var user = result.Value!;

        return Ok(new MeResponse(user.Id, user.UserName, user.Status, user.IsSiteAdmin, user.AvatarVersion,
            user.OnboardingDoneAt));
    }
}