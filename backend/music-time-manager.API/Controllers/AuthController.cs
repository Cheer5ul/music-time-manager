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
        // Real client IP: Program takes it from Cloudflare's CF-Connecting-IP.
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
            registerUserRequest.Email,
            registerUserRequest.EmailCode,
            registerUserRequest.ConsentVersion,
            ct);

        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);

        ipGuard.Record(ip);

        return Ok();
    }

    /// <summary>Sends a code that proves the address is yours: for sign-up and for attaching an email later.</summary>
    [HttpPost("email/code")]
    [AllowAnonymous]
    [EnableRateLimiting("email")]
    public async Task<ActionResult> SendEmailCode([FromBody] EmailRequest request, CancellationToken ct)
    {
        var result = await _userService.SendEmailCode(request.Email, ct);
        return result.IsFailure ? _failureHandler.HandleFailure(result, HttpContext) : Ok();
    }

    /// <summary>Answers the same whether or not an account has this email.</summary>
    [HttpPost("password/forgot")]
    [AllowAnonymous]
    [EnableRateLimiting("email")]
    public async Task<ActionResult> ForgotPassword([FromBody] EmailRequest request, CancellationToken ct)
    {
        var result = await _userService.SendPasswordResetCode(request.Email, ct);
        return result.IsFailure ? _failureHandler.HandleFailure(result, HttpContext) : Ok();
    }

    [HttpPost("password/reset")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<ActionResult> ResetPassword([FromBody] ResetPasswordRequest request, CancellationToken ct)
    {
        var result = await _userService.ResetPassword(request.Email, request.Code, request.NewPassword, ct);
        return result.IsFailure ? _failureHandler.HandleFailure(result, HttpContext) : Ok();
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    [DenyIfAuthenticated]
    public async Task<ActionResult> Login([FromBody] LoginUserRequest loginUserRequest,
        CancellationToken ct)
    {
        var result = await _userService.Login(loginUserRequest.Username, loginUserRequest.Password, loginUserRequest.ConsentVersion, ct);

        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);

        AuthCookies.Write(Response, result.Value!, _jwtOptions.ExpiresHours);
        return Ok();
    }

    /// <summary>Trades the refresh cookie for new session cookies, so the app keeps the user signed in.</summary>
    [HttpPost("refresh")]
    [AllowAnonymous]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> Refresh(CancellationToken ct)
    {
        var refreshToken = Request.Cookies[AuthCookies.Refresh];
        var tokens = string.IsNullOrEmpty(refreshToken) ? null : await _userService.Refresh(refreshToken, ct);
        if (tokens is null)
        {
            AuthCookies.Clear(Response);
            return Unauthorized();
        }

        AuthCookies.Write(Response, tokens, _jwtOptions.ExpiresHours);
        return Ok();
    }

    // Anonymous on purpose: signing out must work after the access token has expired.
    [HttpPost("logout")]
    [AllowAnonymous]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> Logout(CancellationToken ct)
    {
        var refreshToken = Request.Cookies[AuthCookies.Refresh];
        if (!string.IsNullOrEmpty(refreshToken)) await _userService.Logout(refreshToken, ct);
        AuthCookies.Clear(Response);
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
            user.OnboardingDoneAt, user.Email));
    }
}