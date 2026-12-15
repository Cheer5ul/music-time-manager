using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using music_time_manager.API.Authorization;
using music_time_manager.API.DTOs;
using music_time_manager.API.Extensions;
using music_time_manager.Application.Services;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Core.Result;

namespace music_time_manager.API.Controllers;

public record LearningTitleRequest(string? Title);
public record LearningStepRequest(string? Title, string? Description);
public record LearningVideoRequest(string? Title, string? Url, string? BackupUrl);
public record LearningOrderRequest(List<Guid>? Ids);
public record LearningEditorRequest(bool CanEdit);

/// <summary>
/// Site-wide learning catalog: sections, numbered steps and video lessons.
/// Every approved user reads it; the admin and the users the admin allows change it.
/// </summary>
[ApiController]
[Route("learning")]
[Authorize]
[EnableRateLimiting("per-user")]
public class LearningController(ILearningService learning, IFailureHandler failureHandler) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<LearningCatalog>> Get(CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Ok(await learning.Get(userId, ct));
    }

    [HttpPost("sections")]
    public async Task<ActionResult<CreatedResponse>> AddSection([FromBody] LearningTitleRequest request,
        CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Created(await learning.AddSection(userId, request.Title, ct));
    }

    [HttpPatch("sections/{id:guid}")]
    public async Task<ActionResult> UpdateSection(Guid id, [FromBody] LearningTitleRequest request, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await learning.UpdateSection(userId, id, request.Title, ct));
    }

    [HttpDelete("sections/{id:guid}")]
    public Task<ActionResult> DeleteSection(Guid id, CancellationToken ct) => Delete(LearningLevel.Section, id, ct);

    /// <summary>Uploads or replaces the section picture (multipart field "file").</summary>
    [HttpPut("sections/{id:guid}/avatar")]
    [RequestSizeLimit(1024 * 1024)]
    public async Task<ActionResult<AvatarResponse>> SetSectionAvatar(Guid id, IFormFile file, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        using var buffer = new MemoryStream();
        await file.OpenReadStream().CopyToAsync(buffer, ct);
        var result = await learning.SetSectionAvatar(userId, id, buffer.ToArray(), ct);
        return result.IsFailure ? failureHandler.HandleFailure(result, HttpContext) : Ok(new AvatarResponse(result.Value));
    }

    [HttpDelete("sections/{id:guid}/avatar")]
    public async Task<ActionResult> RemoveSectionAvatar(Guid id, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await learning.RemoveSectionAvatar(userId, id, ct));
    }

    /// <summary>URLs carry ?v=version, so the browser may cache the picture for good.</summary>
    [HttpGet("sections/{id:guid}/avatar")]
    [DisableRateLimiting]
    public async Task<ActionResult> GetSectionAvatar(Guid id, [FromServices] ILearningRepository repository,
        CancellationToken ct)
    {
        if (await repository.GetSectionAvatar(id, ct) is not { } avatar) return NotFound();
        Response.Headers.CacheControl = "private, max-age=31536000, immutable";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(avatar.Data, avatar.ContentType);
    }

    [HttpPut("sections/order")]
    public Task<ActionResult> ReorderSections([FromBody] LearningOrderRequest request, CancellationToken ct) =>
        Reorder(LearningLevel.Section, null, request, ct);

    [HttpPost("sections/{sectionId:guid}/steps")]
    public async Task<ActionResult<CreatedResponse>> AddStep(Guid sectionId, [FromBody] LearningStepRequest request,
        CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Created(await learning.AddStep(userId, sectionId, request.Title, request.Description, ct));
    }

    [HttpPut("sections/{sectionId:guid}/steps/order")]
    public Task<ActionResult> ReorderSteps(Guid sectionId, [FromBody] LearningOrderRequest request,
        CancellationToken ct) =>
        Reorder(LearningLevel.Step, sectionId, request, ct);

    [HttpPatch("steps/{id:guid}")]
    public async Task<ActionResult> UpdateStep(Guid id, [FromBody] LearningStepRequest request, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await learning.UpdateStep(userId, id, request.Title, request.Description, ct));
    }

    [HttpDelete("steps/{id:guid}")]
    public Task<ActionResult> DeleteStep(Guid id, CancellationToken ct) => Delete(LearningLevel.Step, id, ct);

    [HttpPost("steps/{stepId:guid}/videos")]
    public async Task<ActionResult<CreatedResponse>> AddVideo(Guid stepId, [FromBody] LearningVideoRequest request,
        CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Created(await learning.AddVideo(userId, stepId, request.Title, request.Url, request.BackupUrl, ct));
    }

    [HttpPut("steps/{stepId:guid}/videos/order")]
    public Task<ActionResult> ReorderVideos(Guid stepId, [FromBody] LearningOrderRequest request,
        CancellationToken ct) =>
        Reorder(LearningLevel.Video, stepId, request, ct);

    [HttpPatch("videos/{id:guid}")]
    public async Task<ActionResult> UpdateVideo(Guid id, [FromBody] LearningVideoRequest request, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await learning.UpdateVideo(userId, id, request.Title, request.Url, request.BackupUrl, ct));
    }

    [HttpDelete("videos/{id:guid}")]
    public Task<ActionResult> DeleteVideo(Guid id, CancellationToken ct) => Delete(LearningLevel.Video, id, ct);

    /// <summary>Ids of the users the admin allowed to edit (the admin edits anyway).</summary>
    [HttpGet("editors")]
    [Authorize(Policy = Policies.SiteAdmin)]
    public async Task<ActionResult<List<Guid>>> GetEditors(CancellationToken ct) => Ok(await learning.GetEditors(ct));

    [HttpPut("editors/{userId:guid}")]
    [Authorize(Policy = Policies.SiteAdmin)]
    public async Task<ActionResult> SetEditor(Guid userId, [FromBody] LearningEditorRequest request,
        CancellationToken ct) =>
        Respond(await learning.SetEditor(userId, request.CanEdit, ct));

    private async Task<ActionResult> Delete(LearningLevel level, Guid id, CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await learning.Delete(userId, level, id, ct));
    }

    private async Task<ActionResult> Reorder(LearningLevel level, Guid? parentId, LearningOrderRequest request,
        CancellationToken ct)
    {
        if (User.GetUserId() is not { } userId) return Unauthorized();
        return Respond(await learning.Reorder(userId, level, parentId, request.Ids ?? [], ct));
    }

    private ActionResult<CreatedResponse> Created(ResultT<Guid> result) =>
        result.IsFailure ? failureHandler.HandleFailure(result, HttpContext) : Ok(new CreatedResponse(result.Value));

    private ActionResult Respond(Result result) =>
        result.IsFailure ? failureHandler.HandleFailure(result, HttpContext) : Ok();
}
