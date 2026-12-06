using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using music_time_manager.API.Authorization;
using music_time_manager.API.DTOs;
using music_time_manager.Application.DTOs;
using music_time_manager.Application.Services;
using CoreStatus = music_time_manager.Core.Models.Status;

namespace music_time_manager.API.Controllers;

[ApiController]
[Route("groups/{groupId:guid}/subtasks")]
[GroupMember]
[music_time_manager.API.Events.TaskEvents]
public class SubtaskController : ControllerBase
{
    private readonly ISubtaskService _subtaskService;
    private readonly IFailureHandler _failureHandler;
    
    public SubtaskController(ISubtaskService subtaskService, 
        IFailureHandler failureHandler)
    {
        _subtaskService = subtaskService;
        _failureHandler = failureHandler;
    }

    [Authorize]
    [HttpGet]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult<List<SubtaskResponse>>> GetSubtasks(Guid groupId, [FromQuery] SubtaskRequestFilter request,
        CancellationToken ct)
    {
        var subtasks = await _subtaskService.GetSubtasks(
            groupId, request.Status,
            request.IsOverdue,
            request.AssigneeId,
            request.TaskId,
            ct);
        
        if(subtasks.IsFailure) return _failureHandler.HandleFailure(subtasks, HttpContext);

        var response = subtasks.Value.subtasks!
            .Select(s => new SubtaskResponse(
                Id: s.Id,
                Title: s.Title,
                Status: s.Status,
                IsOverdue: subtasks.Value.dateTimes[s.Id] < DateTime.UtcNow && s.Status != CoreStatus.Done,
                TaskId: s.TaskId))
            .ToList();
        
        return Ok(response);
    }
    
    [Authorize]
    [HttpPost("/groups/{groupId:guid}/tasks/{taskId:guid}/subtasks")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> CreateSubtask(Guid groupId, Guid taskId, [FromBody] CreateSubtaskRequest subtaskRequest,
        CancellationToken ct)
    {
        var result = await _subtaskService.CreateSubtask(groupId, taskId, subtaskRequest.Title, ct);
        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        
        return Ok();
    }

    [Authorize]
    [HttpPatch("{id:guid}")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> UpdateSubtaskTitle(Guid groupId, Guid id, [FromBody] UpdateSubtaskTitleRequest request,
        CancellationToken ct)
    {
        var result = await _subtaskService.UpdateSubtaskTitle(groupId, id, request.NewTitle, ct);
        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        
        return Ok();
    }

    [Authorize]
    [HttpPatch("{id:guid}/status")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> UpdateSubtaskStatus(Guid groupId, Guid id, [FromQuery] UpdateStatusRequest request,
        CancellationToken ct)
    {
        var result = await _subtaskService.UpdateSubtaskStatus(groupId, id, request.Status, ct);
        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        
        return Ok();
    }
    
    [Authorize]
    [HttpPut("{id:guid}/assignees")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> AssignUsers(Guid groupId, Guid id, [FromBody] AssigneesUpdateRequest request,
        CancellationToken ct)
    {
        var result = await _subtaskService.AssignUsersToSubtask(groupId, id, request.UserIds, ct);
        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        
        return Ok();
    }

    [Authorize]
    [HttpDelete("{id:guid}")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> DeleteSubtask(Guid groupId, Guid id, CancellationToken ct)
    {
        var result = await _subtaskService.DeleteSubtask(groupId, id, ct);
        if (result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        
        return Ok();
    }
}