using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Infrastructure;
using music_time_manager.Core.Errors;
using music_time_manager.Core.Errors.User;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Core.Result;
using music_time_manager.Persistence.Repositories;
using Task = music_time_manager.Core.Models.Task;

namespace music_time_manager.Application.Services;

public class TaskService : ITaskService
{
    private readonly ITaskRepository _taskRepository;
    private readonly IUserRepository _userRepository;
    private readonly ITelegramNotificationSender _tgNotificationSender;
    private readonly IGroupRepository _groupRepository;

    public TaskService(ITaskRepository repository,
        IUserRepository userRepository,
        ITelegramNotificationSender tgNotificationSender,
        IGroupRepository groupRepository)
    {
        _groupRepository = groupRepository;
        _taskRepository = repository;
        _userRepository = userRepository;
        _tgNotificationSender = tgNotificationSender;
    }

    public async Task<ResultT<List<TaskWithAssignees>>> GetTasks(
        Guid groupId,
        Status? status,
        bool? isOverdue,
        Guid? assigneeId,
        Guid? createdBy,
        DateTime? dueBefore,
        DateTime? dueAfter,
        bool? hasAssignees,
        CancellationToken ct = default)
    {
        var tasks = await _taskRepository.GetTasks(
            groupId,
            status,
            isOverdue,
            assigneeId,
            createdBy,
            dueBefore,
            dueAfter,
            hasAssignees,
            ct);

        return ResultT<List<TaskWithAssignees>>.Success(tasks);
    }

    public async Task<ResultT<(Task task, IReadOnlyList<TaskAssignee> assignees)>> GetTask(
        Guid groupId, Guid taskId, CancellationToken ct = default)
    {
        var doesTaskExist = await _taskRepository.DoesTaskExist(groupId, taskId, ct);
        if(doesTaskExist == false) return ResultT<(Task task, IReadOnlyList<TaskAssignee> assignees)>
            .Failures([TaskErrors.DoesNotExist(taskId)]);

        var taskAndAssignees = await _taskRepository.GetTask(groupId, taskId, ct);

        return ResultT<(Task task, IReadOnlyList<TaskAssignee> assignees)>.Success(taskAndAssignees);
    }

    public async Task<Result> CreateTask(Guid groupId, string title, DateTime dueDate,
        Guid createdBy, string? description, int? durationMinutes = null, int[]? reminderMinutes = null,
        CancellationToken ct = default)
    {
        var doesUserExist = await _userRepository.GetById(createdBy, ct);
        if(doesUserExist is null) return Result.Failures([UserErrors.DoesNotExist(createdBy)]);

        var task = Task.Create(
            title,
            dueDate,
            createdBy,
            new List<Subtask>(),
            description,
            null,
            durationMinutes,
            reminderMinutes: reminderMinutes);

        if(task.IsFailure) return Result.Failures(task.Errors);

        await  _taskRepository.CreateTask(groupId, task.Value!, ct);

        return Result.Success;
    }

    public async Task<Result> AssignUsersToTask(Guid groupId, Guid taskId, List<Guid> userIds, CancellationToken ct = default)
    {
        if (userIds.Count == 0)
        {
            return Result.Failures([TaskErrors.MustHaveAtLeastOneAssignee()]);
        }

        var doesTaskExist = await _taskRepository.DoesTaskExist(groupId, taskId, ct);
        if(!doesTaskExist) return Result.Failures([TaskErrors.DoesNotExist(taskId)]);

        var notMember = await FindNonMember(groupId, userIds, ct);
        if (notMember is not null) return Result.Failures([TaskErrors.AssigneeNotInGroup(notMember.Value)]);

        var assignees = userIds
            .Select(userId => TaskAssignee.Reconstitute(taskId, userId, null))
            .ToList();

        await _taskRepository.ReplaceTaskAssignees(taskId, assignees, ct);

        var (task, _) = await _taskRepository.GetTask(groupId, taskId, ct);
        // Assignees are members (checked above), so any of them can read the project.
        var project = await _groupRepository.GetForMember(groupId, userIds[0], ct);
        var title = BotText.Clip(task.Title);
        await _tgNotificationSender.NotifyUsersAsync(userIds,
            new BotText($"Вам назначено задание «{title}».", $"You were assigned the task “{title}”.")
                .InProject(project is { IsPersonal: false } ? project.Name : null), ct);

        return Result.Success;
    }

    public async Task<Result> UpdateStatus(Guid groupId, Guid taskId, Status status, CancellationToken ct = default)
    {
        var doesTaskExist = await _taskRepository.DoesTaskExist(groupId, taskId, ct);
        if(!doesTaskExist) return Result.Failures([TaskErrors.DoesNotExist(taskId)]);

        await _taskRepository.UpdateTaskStatus(taskId, status, ct);
        return Result.Success;
    }

    public async Task<Result> UpdateTaskTitle(
        Guid groupId, Guid id, string? title,
        CancellationToken ct = default)
    {
        var doesTaskExist = await _taskRepository.DoesTaskExist(groupId, id, ct);
        if(!doesTaskExist) return Result.Failures([TaskErrors.DoesNotExist(id)]);

        var result = Task.UpdateTitle(title);
        if(result.IsFailure) return Result.Failures(result.Errors);

        await _taskRepository.UpdateTaskTitle(id, title, ct);
        return Result.Success;
    }

    public async Task<Result> UpdateTaskDescription(
        Guid groupId, Guid id, string? description, CancellationToken ct = default)
    {
        var doesTaskExist = await _taskRepository.DoesTaskExist(groupId, id, ct);
        if(!doesTaskExist) return Result.Failures([TaskErrors.DoesNotExist(id)]);

        var result = Task.UpdateDescription(description);
        if(result.IsFailure) return Result.Failures(result.Errors);

        await _taskRepository.UpdateTaskDescription(id, description, ct);
        return Result.Success;
    }

    public async Task<Result> UpdateTaskDueDate(
        Guid groupId, Guid id, DateTime? dueDate, CancellationToken ct = default)
    {
        var doesTaskExist = await _taskRepository.DoesTaskExist(groupId, id, ct);
        if(!doesTaskExist) return Result.Failures([TaskErrors.DoesNotExist(id)]);

        var result = Task.UpdateDueDate(dueDate);
        if(result.IsFailure) return Result.Failures(result.Errors);

        await _taskRepository.UpdateTaskDueDate(id, dueDate.Value, ct);
        return Result.Success;
    }

    public async Task<Result> UpdateTaskDuration(
        Guid groupId, Guid id, int? durationMinutes, CancellationToken ct = default)
    {
        var doesTaskExist = await _taskRepository.DoesTaskExist(groupId, id, ct);
        if(!doesTaskExist) return Result.Failures([TaskErrors.DoesNotExist(id)]);

        var result = Task.UpdateDuration(durationMinutes);
        if(result.IsFailure) return Result.Failures(result.Errors);

        await _taskRepository.UpdateTaskDuration(id, durationMinutes, ct);
        return Result.Success;
    }

    public async Task<Result> UpdateTaskReminders(
        Guid groupId, Guid id, int[] reminderMinutes, CancellationToken ct = default)
    {
        var doesTaskExist = await _taskRepository.DoesTaskExist(groupId, id, ct);
        if(!doesTaskExist) return Result.Failures([TaskErrors.DoesNotExist(id)]);

        var result = Task.UpdateReminders(reminderMinutes);
        if(result.IsFailure) return Result.Failures(result.Errors);

        await _taskRepository.UpdateTaskReminders(id, Task.NormalizeReminders(reminderMinutes)!, ct);
        return Result.Success;
    }

    public async Task<Result> RecreateTask(Guid groupId, Guid taskId,
        DateTime newDueDate,
        string? newTitle,
        string? newDescription,
        List<Guid>? newAssigneeIds,
        bool keepSubtasks = true,
        CancellationToken ct = default)
    {
        var doesTaskExist = await _taskRepository.DoesTaskExist(groupId, taskId, ct);
        if(doesTaskExist == false) return Result.Failures([TaskErrors.DoesNotExist(taskId)]);

        var (originalTask, originalAssignees) = await _taskRepository.GetTask(groupId, taskId, ct);

        var newTask = Task.Create(
            title: newTitle ?? originalTask.Title,
            dueDate: newDueDate,
            createdBy: originalTask.CreatedBy,
            subtasks: new List<Subtask>(),
            description: newDescription ?? originalTask.Description,
            recreatedFromTaskId: taskId,
            durationMinutes: originalTask.DurationMinutes,
            recreatedFromTitle: originalTask.Title,
            reminderMinutes: originalTask.ReminderMinutes);

        if(newTask.IsFailure) return Result.Failures(newTask.Errors);

        var assigneeIds = newAssigneeIds ?? originalAssignees.Select(a => a.UserId).ToList();
        var notMember = await FindNonMember(groupId, assigneeIds, ct);
        if (notMember is not null) return Result.Failures([TaskErrors.AssigneeNotInGroup(notMember.Value)]);

        await _taskRepository.RecreateTask(groupId, newTask.Value!, assigneeIds, keepSubtasks, ct);
        return Result.Success;
    }

    public async Task<Result> Delete(Guid groupId, Guid taskId,
        CancellationToken ct = default)
    {
        var doesTaskExist = await _taskRepository.DoesTaskExist(groupId, taskId, ct);
        if (!doesTaskExist) return Result.Failures([TaskErrors.DoesNotExist(taskId)]);

        await _taskRepository.DeleteTask(taskId, ct);
        return Result.Success;
    }

    private async Task<Guid?> FindNonMember(Guid groupId, IEnumerable<Guid> userIds, CancellationToken ct)
    {
        foreach (var userId in userIds)
            if (await _groupRepository.GetRole(groupId, userId, ct) is null) return userId;
        return null;
    }
}
