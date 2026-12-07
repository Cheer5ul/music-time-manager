using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using music_time_manager.API.Authorization;
using music_time_manager.API.DTOs;
using music_time_manager.API.Extensions;
using music_time_manager.Application.DTOs;
using music_time_manager.Application.Services;
using CoreStatus = music_time_manager.Core.Models.Status;

namespace music_time_manager.API.Controllers;

[ApiController]
[Route("groups/{groupId:guid}/tasks")]
[GroupMember]
[music_time_manager.API.Events.TaskEvents]
public class TaskController : ControllerBase
{
    private readonly ITaskService _taskService;
    private readonly IFailureHandler _failureHandler;
    public TaskController(ITaskService taskService,
        IFailureHandler failureHandler)
    {
        _taskService = taskService;
        _failureHandler = failureHandler;
    }

    [Authorize]
    [HttpGet]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult<List<TaskResponse>>> GetTasks(Guid groupId, [FromQuery] TaskRequestFilter request, 
        CancellationToken ct)
    {
        var result = await _taskService.GetTasks(
            groupId, status: request.Status,
            isOverdue: request.IsOverdue,
            assigneeId: request.AssigneeId,
            createdBy: request.CreatedBy,
            dueBefore: request.DueBefore,
            dueAfter: request.DueAfter,
            hasAssignees: request.HasAssignees,
            ct);
        
        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        
        var response = result.Value!.Select(item => TaskResponse.From(item)).ToList();
        
        return Ok(response);
    }

    [Authorize]
    [HttpGet("{id:guid}")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult<TaskResponse>> GetTask(Guid groupId, Guid id, CancellationToken ct)
    {
        var result = await _taskService.GetTask(groupId, id, ct);
        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);

        var assigneesResponse = result.Value.assignees
            .Select(ta => new UserResponseWithId(
                ta.UserId,
                ta.UserName))
            .ToList();
        
        var subtasksResponse = result.Value.task.SubTasks
            .Select(st => new SubtaskResponse(
                st.Id,
                st.Title,
                st.Status,
                result.Value.task.IsOverdue && st.Status != CoreStatus.Done,
                result.Value.task.Id))
            .ToList();
        
        var response = new TaskResponse(
            result.Value.task.Id,
            result.Value.task.Title,
            result.Value.task.Description,
            result.Value.task.DueDate,
            result.Value.task.CreatedAt,
            result.Value.task.Status,
            result.Value.task.IsOverdue,
            result.Value.task.CreatedBy,
            result.Value.task.RecreatedFromTaskId,
            assigneesResponse,
            subtasksResponse,
            DurationMinutes: result.Value.task.DurationMinutes,
            RecreatedFromTitle: result.Value.task.RecreatedFromTitle,
            ReminderMinutes: result.Value.task.ReminderMinutes);
        
        return Ok(response);
    }
    
    [Authorize]
    [HttpPost]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> CreateTask(Guid groupId,
        [FromBody] TaskRequest request,
        CancellationToken ct)
    {
        var createdBy = User.GetUserId();
        if (createdBy is null) return Unauthorized();
        
        var result = await _taskService.CreateTask(
            groupId, request.Title,
            request.DueDate,
            createdBy.Value,
            request.Description,
            request.DurationMinutes,
            request.ReminderMinutes,
            ct);
        
        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        
        return Ok();
    }

    [Authorize]
    [HttpPut("{id:guid}/assignees")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> AssignUsers(Guid groupId, Guid id, [FromBody] AssigneesUpdateRequest request,
        CancellationToken ct)
    {
        var result = await _taskService.AssignUsersToTask(groupId, id, request.UserIds, ct);
        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        
        return Ok();
    }

    [Authorize]
    [HttpPatch("{id:guid}/status")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> UpdateStatus(Guid groupId, Guid id, [FromQuery] UpdateStatusRequest request,
        CancellationToken ct)
    {
        var result = await _taskService.UpdateStatus(groupId, id, request.Status, ct);
        
        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        
        return Ok();
    }

    [Authorize]
    [HttpPatch("{id:guid}/")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> UpdateTask(Guid groupId, Guid id, [FromBody] UpdateTaskRequest request,
        CancellationToken ct)
    {
        if (request.Title is not null)
        {
            var result = await _taskService.UpdateTaskTitle(groupId, id, request.Title, ct);
            if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        }
        if (request.Description is not null)
        {
            var result = await _taskService.UpdateTaskDescription(groupId, id, request.Description, ct);
            if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        }
        if (request.DueDate is not null)
        {
            var result = await _taskService.UpdateTaskDueDate(groupId, id, request.DueDate, ct);
            if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        }
        if (request.DurationMinutes is not null)
        {
            var minutes = request.DurationMinutes == 0 ? null : request.DurationMinutes;
            var result = await _taskService.UpdateTaskDuration(groupId, id, minutes, ct);
            if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        }
        if (request.ReminderMinutes is not null)
        {
            var result = await _taskService.UpdateTaskReminders(groupId, id, request.ReminderMinutes, ct);
            if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        }
        return Ok();
    }

    [Authorize]
    [HttpPost("{id:guid}/recreate")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> RecreateTask(Guid groupId, Guid id, [FromQuery] TaskRecreateRequest request,
        CancellationToken ct)
    {
        var result = await _taskService.RecreateTask(
            groupId, id,
            request.DueDate,
            request.Title,
            request.Description,
            request.AssigneeIds,
            request.KeepSubtasks,
            ct);
        
        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
        
        return Ok();
    }

    [Authorize]
    [HttpDelete("{id:guid}")]
    [EnableRateLimiting("per-user")]
    public async Task<ActionResult> DeleteTask(Guid groupId, Guid id, CancellationToken ct)
    {
        var result = await _taskService.Delete(groupId, id, ct);
        
        if(result.IsFailure) return _failureHandler.HandleFailure(result, HttpContext);
            
        return Ok(result);
    }
}