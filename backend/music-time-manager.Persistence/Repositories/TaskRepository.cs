using Microsoft.EntityFrameworkCore;
using music_time_manager.Core.Models;
using music_time_manager.Persistence.Entities;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Persistence.Repositories;

public class TaskRepository : ITaskRepository
{
    private readonly MusicTimeManagerDbContext _dbContext;

    public TaskRepository(MusicTimeManagerDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public async Task<List<TaskWithAssignees>> GetTasks(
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
        var query = _dbContext.Tasks.AsNoTracking().Where(t => t.GroupId == groupId);

        if(status.HasValue)
            query = query.Where(t => t.Status == status.Value);
        if (isOverdue.HasValue)
            query = isOverdue.Value
                ? query.Where(t => t.DueDate.AddMinutes(t.DurationMinutes ?? 0) < DateTime.UtcNow && t.Status != Status.Done)
                : query.Where(t => t.DueDate.AddMinutes(t.DurationMinutes ?? 0) >= DateTime.UtcNow || t.Status == Status.Done);
        if(assigneeId.HasValue)
            query = query.Where(t => t.TaskAssignees.Any(ta => ta.UserId == assigneeId.Value));
        if(createdBy.HasValue)
            query = query.Where(t => t.CreatedBy == createdBy.Value);
        if (dueBefore.HasValue)
            query = query.Where(t => t.DueDate < dueBefore.Value);
        if (dueAfter.HasValue)
            query = query.Where(t => t.DueDate > dueAfter.Value);
        if(hasAssignees.HasValue)
            query = hasAssignees.Value
                ? query.Where(t => t.TaskAssignees.Any())
                : query.Where(t => !t.TaskAssignees.Any());


        // Lists show who works on a task and subtask progress, so load both in the same query.
        var taskEntities = await query
            .Include(t => t.Release)
            .Include(t => t.SubtaskEntities)
            .Include(t => t.TaskAssignees).ThenInclude(ta => ta.User)
            .AsSplitQuery()
            .ToListAsync(ct);

        var offers = await OpenOffers(taskEntities.Select(t => t.Id).ToList(), ct);
        var tasks = taskEntities
            .Select(te => new TaskWithAssignees(
                Core.Models.Task.Reconstitute(
                    te.Id,
                    te.Title,
                    te.DueDate,
                    te.CreatedAt,
                    te.Status,
                    te.CreatedBy,
                    te.SubtaskEntities.Select(s => Subtask.Reconstitute(s.Id, s.Title, s.Status, s.TaskId)).ToList(),
                    te.Description,
                    te.RecreatedFromTaskId,
                    te.DurationMinutes,
                    te.RecreatedFromTitle,
                    te.ReminderMinutes),
                te.TaskAssignees.Select(ta => TaskAssignee.Reconstitute(ta.TaskId, ta.UserId, ta.User.UserName)).ToList(),
                te.ReleaseId, te.Release?.Title, offers.GetValueOrDefault(te.Id)))
            .ToList();

        return tasks;
    }

    /// <summary>Who each task is being handed to (oldest open offer), for the "handing over" badge in lists.</summary>
    private async Task<Dictionary<Guid, TaskAssignee>> OpenOffers(List<Guid> taskIds, CancellationToken ct)
    {
        var rows = await (
            from h in _dbContext.TaskHandoffs
            where taskIds.Contains(h.TaskId) && h.State == HandoffState.Open && h.Kind == HandoffKind.Offer
            join u in _dbContext.Users on h.ToUserId equals u.Id
            orderby h.CreatedAt
            select new { h.TaskId, u.Id, u.UserName }).ToListAsync(ct);
        return rows.GroupBy(r => r.TaskId)
            .ToDictionary(g => g.Key, g => TaskAssignee.Reconstitute(g.Key, g.First().Id, g.First().UserName));
    }

    public async Task<List<ProjectTask>> GetTasksForUser(Guid userId, bool assignedOnly, CancellationToken ct = default)
    {
        // Membership is the filter: tasks of groups the user left never show up.
        var query = _dbContext.Tasks.AsNoTracking()
            .Where(t => t.Group != null && t.Group.Members.Any(m => m.UserId == userId));
        if (assignedOnly) query = query.Where(t => t.TaskAssignees.Any(ta => ta.UserId == userId));

        var entities = await query
            .Include(t => t.Group)
            .Include(t => t.Release)
            .Include(t => t.SubtaskEntities)
            .Include(t => t.TaskAssignees).ThenInclude(ta => ta.User)
            .AsSplitQuery()
            .OrderBy(t => t.DueDate)
            .ToListAsync(ct);

        var offers = await OpenOffers(entities.Select(t => t.Id).ToList(), ct);
        return entities.Select(te => new ProjectTask(
            new TaskWithAssignees(
                Core.Models.Task.Reconstitute(te.Id, te.Title, te.DueDate, te.CreatedAt, te.Status, te.CreatedBy,
                    te.SubtaskEntities.Select(s => Subtask.Reconstitute(s.Id, s.Title, s.Status, s.TaskId)).ToList(),
                    te.Description, te.RecreatedFromTaskId, te.DurationMinutes, te.RecreatedFromTitle, te.ReminderMinutes),
                te.TaskAssignees.Select(ta => TaskAssignee.Reconstitute(ta.TaskId, ta.UserId, ta.User.UserName)).ToList(),
                te.ReleaseId, te.Release?.Title, offers.GetValueOrDefault(te.Id)),
            te.GroupId!.Value,
            te.Group!.Name)).ToList();
    }

    public async Task<(Core.Models.Task task, IReadOnlyList<TaskAssignee> assignees)> GetTask(
        Guid groupId, Guid taskId, CancellationToken ct = default)
    {
        var taskEntity = await _dbContext.Tasks
            .AsNoTracking()
            .FirstAsync(t => t.Id == taskId && t.GroupId == groupId, ct);

        var subtaskEntities = await _dbContext.Subtasks
            .AsNoTracking()
            .Where(ste => ste.TaskId == taskId)
            .ToListAsync(ct);

        var taskAssigneeEntities = await _dbContext.TaskAssignees
            .AsNoTracking()
            .Where(tae => tae.TaskId == taskId)
            .Include(tae => tae.User)
            .ToListAsync(ct);

        var subtasks = subtaskEntities
            .Select(ste => Subtask.Reconstitute(
                ste.Id,
                ste.Title,
                ste.Status,
                ste.TaskId))
            .ToList();

        var taskAssignees = taskAssigneeEntities
            .Select(tae => TaskAssignee.Reconstitute(
                tae.TaskId,
                tae.UserId,
                tae.User.UserName))
            .ToList();

        var task = Core.Models.Task.Reconstitute(
            taskEntity.Id,
            taskEntity.Title,
            taskEntity.DueDate,
            taskEntity.CreatedAt,
            taskEntity.Status,
            taskEntity.CreatedBy,
            subtasks,
            taskEntity.Description,
            taskEntity.RecreatedFromTaskId,
            taskEntity.DurationMinutes,
            taskEntity.RecreatedFromTitle,
            taskEntity.ReminderMinutes);

        return (task, taskAssignees);
    }

    public async Task<(List<Subtask> subtasks, Dictionary<Guid, DateTime> dateTimes)> GetSubTasks(
        Guid groupId,
        Status? status,
        bool? isOverdue,
        Guid? assigneeId,
        Guid? taskId,
        CancellationToken ct = default)
    {
        var query = _dbContext.Subtasks.AsNoTracking().Where(st => st.Task.GroupId == groupId);

        if (status.HasValue)
            query = query.Where(st => st.Status == status.Value);
        if (isOverdue.HasValue)
            query = isOverdue.Value
                ? query.Where(st => st.Task.DueDate.AddMinutes(st.Task.DurationMinutes ?? 0) < DateTime.UtcNow && st.Status != Status.Done)
                : query.Where(st => st.Task.DueDate.AddMinutes(st.Task.DurationMinutes ?? 0) >= DateTime.UtcNow || st.Status == Status.Done);
        if (assigneeId.HasValue)
            query = query.Where(st => st.Task.TaskAssignees.Any(ta => ta.UserId == assigneeId.Value));
        if(taskId.HasValue)
            query = query.Where(st => st.TaskId == taskId.Value);

        var subtaskEntities = await
            query.Include(st => st.Task).ToListAsync(ct);

        var subtasks = subtaskEntities
            .Select(se => Subtask.Reconstitute(
                se.Id,
                se.Title,
                se.Status,
                se.TaskId))
            .ToList();

        var dateTimes = new Dictionary<Guid, DateTime>();
        foreach (var stEntity in subtaskEntities)
        {
            dateTimes.Add(stEntity.Id, stEntity.Task.DueDate.AddMinutes(stEntity.Task.DurationMinutes ?? 0));
        }

        return (subtasks, dateTimes);
    }

    public async Task CreateTask(Guid groupId, Core.Models.Task task, CancellationToken ct = default)
    {
        var taskEntity = new TaskEntity()
        {
            Id = task.Id,
            Title = task.Title,
            Description = task.Description,
            DueDate = task.DueDate,
            DurationMinutes = task.DurationMinutes,
            ReminderMinutes = task.ReminderMinutes,
            CreatedAt = task.CreatedAt,
            CreatedBy = task.CreatedBy,
            GroupId = groupId,
            Status = task.Status,
            RecreatedFromTaskId = null,
            SubtaskEntities = new List<SubtaskEntity>()
        };

        await _dbContext.Tasks.AddAsync(taskEntity, ct);
        await _dbContext.SaveChangesAsync(ct);
    }

    public async Task ReplaceTaskAssignees(Guid taskId, List<TaskAssignee> assignees, CancellationToken ct = default)
    {
        var strategy = _dbContext.Database.CreateExecutionStrategy();

        await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await _dbContext.Database.BeginTransactionAsync(ct);

            await _dbContext.TaskAssignees
                .Where(tae => tae.TaskId == taskId)
                .ExecuteDeleteAsync(ct);

            var entities = assignees.Select(a => new TaskAssigneeEntity()
            {
                TaskId = taskId,
                UserId = a.UserId
            });

            await _dbContext.TaskAssignees.AddRangeAsync(entities, ct);
            await _dbContext.SaveChangesAsync(ct);

            await transaction.CommitAsync(ct);
        });
    }

    public async Task ReplaceSubtaskAssignees(Guid subtaskId, List<SubtaskAssignee> assignees, CancellationToken ct = default)
    {
        await _dbContext.SubtaskAssignees
            .Where(ta => ta.SubtaskId == subtaskId)
            .ExecuteDeleteAsync(ct);

        var entities = assignees.Select(a => new SubtaskAssigneeEntity()
        {
            SubtaskId = subtaskId,
            UserId = a.UserId,
        });

        await _dbContext.SubtaskAssignees.AddRangeAsync(entities, ct);
        await _dbContext.SaveChangesAsync(ct);
    }

    public async Task CreateSubtask(Guid taskId, Subtask subtask, CancellationToken ct = default)
    {
        var subtaskEntity = new SubtaskEntity()
        {
            Title = subtask.Title,
            Id = subtask.Id,
            Status = subtask.Status,
            TaskId = taskId,
        };

        await _dbContext.Subtasks.AddAsync(subtaskEntity, ct);
        await _dbContext.SaveChangesAsync(ct);
    }

    public async Task UpdateTaskStatus(Guid taskId, Status status, CancellationToken ct = default)
    {
        await _dbContext.Tasks.Where(t => t.Id == taskId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(t => t.Status, status),
                ct);
    }

    public async Task UpdateTaskTitle(Guid taskId, string title, CancellationToken ct = default)
    {
        await _dbContext.Tasks.Where(t => t.Id == taskId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(t => t.Title, title),
                ct);
    }

    public async Task UpdateTaskDescription(Guid taskId, string description, CancellationToken ct = default)
    {
        await _dbContext.Tasks.Where(t => t.Id == taskId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(t => t.Description, description),
                ct);
    }

    public async Task UpdateTaskDueDate(Guid taskId, DateTime dueDate, CancellationToken ct = default)
    {
        await _dbContext.Tasks.Where(t => t.Id == taskId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(t => t.DueDate, dueDate),
                ct);
    }

    public async Task UpdateTaskDuration(Guid taskId, int? durationMinutes, CancellationToken ct = default)
    {
        await _dbContext.Tasks.Where(t => t.Id == taskId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(t => t.DurationMinutes, durationMinutes),
                ct);
    }

    public async Task UpdateTaskReminders(Guid taskId, int[] reminderMinutes, CancellationToken ct = default)
    {
        await _dbContext.Tasks.Where(t => t.Id == taskId)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.ReminderMinutes, reminderMinutes), ct);
    }

    public async Task UpdateSubtaskTitle(Guid subtaskId, string title, CancellationToken ct = default)
    {
        await _dbContext.Subtasks.Where(st => st.Id == subtaskId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(t => t.Title, title),
                ct);
    }

    public async Task UpdateSubtaskStatus(Guid subtaskId, Status status, CancellationToken ct = default)
    {
        await _dbContext.Subtasks.Where(st => st.Id == subtaskId)
            .ExecuteUpdateAsync(
                s => s.SetProperty(t => t.Status, status),
                ct);
    }

    public async Task RecreateTask(Guid groupId, Core.Models.Task task,
         List<Guid> assigneeIds,
        bool keepSubtasks,
        CancellationToken ct = default)
    {
        var strategy = _dbContext.Database.CreateExecutionStrategy();

        await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await _dbContext.Database.BeginTransactionAsync(ct);
            var oldId = task.RecreatedFromTaskId!.Value;
            // The new task takes the old one's place, release step included.
            var old = await _dbContext.Tasks.AsNoTracking()
                .Where(t => t.Id == oldId && t.GroupId == groupId)
                .Select(t => new { t.ReleaseId, t.ReleasePosition })
                .FirstAsync(ct);

            var newTaskEntity = new TaskEntity()
            {
                Id = task.Id,
                Title = task.Title,
                Description = task.Description,
                DueDate = task.DueDate,
                DurationMinutes = task.DurationMinutes,
                ReminderMinutes = task.ReminderMinutes,
                CreatedAt = task.CreatedAt,
                Status = task.Status,
                CreatedBy = task.CreatedBy,
                GroupId = groupId,
                ReleaseId = old.ReleaseId,
                ReleasePosition = old.ReleasePosition,
                // The old task is deleted below, so only its title is kept.
                RecreatedFromTaskId = null,
                RecreatedFromTitle = task.RecreatedFromTitle
            };

            await _dbContext.Tasks.AddAsync(newTaskEntity, ct);

            var assigneeEntities = assigneeIds.Select(userId => new TaskAssigneeEntity()
            {
                TaskId = task.Id,
                UserId = userId
            });

            await _dbContext.TaskAssignees.AddRangeAsync(assigneeEntities, ct);

            await _dbContext.SaveChangesAsync(ct);
            // Subtasks move over with their assignees (unless declined); then the overdue original goes.
            if (keepSubtasks)
                await _dbContext.Subtasks.Where(s => s.TaskId == oldId)
                    .ExecuteUpdateAsync(u => u.SetProperty(s => s.TaskId, task.Id), ct);
            await _dbContext.Tasks.Where(t => t.Id == oldId).ExecuteDeleteAsync(ct);
            await transaction.CommitAsync(ct);
        });
    }

    public async Task<bool> DoesTaskExist(Guid groupId, Guid taskId, CancellationToken ct = default)
    {
        return await _dbContext.Tasks.AnyAsync(t => t.Id == taskId && t.GroupId == groupId, ct);
    }

    public async Task<bool> DoesSubtaskExist(Guid groupId, Guid subtaskId, CancellationToken ct = default)
    {
        return await _dbContext.Subtasks.AnyAsync(s => s.Id == subtaskId && s.Task.GroupId == groupId, ct);
    }

    public async Task DeleteTask(Guid taskId, CancellationToken ct = default)
    {
        await _dbContext.Tasks.Where(te => te.Id == taskId)
            .ExecuteDeleteAsync(ct);
    }

    public async Task DeleteSubtask(Guid subtaskId, CancellationToken ct = default)
    {
        await _dbContext.Subtasks.Where(t => t.Id == subtaskId)
            .ExecuteDeleteAsync(ct);
    }
}