using music_time_manager.Core.Errors;
using music_time_manager.Core.Result;

namespace music_time_manager.Core.Models;

public class Task
{
    public const int MAX_TITLE_LENGTH = 100; 
    public const int MIN_TITLE_LENGTH = 2;
    public const int MAX_DESCRIPTION_LENGTH = 1000;
    public const int MIN_DURATION_MINUTES = 5;
    public const int MAX_DURATION_MINUTES = 1440;
    public const int MAX_REMINDERS = 5;
    public const int MAX_REMINDER_MINUTES = 40320; // four weeks
    private Task(
        Guid id, string title, DateTime dueDate, DateTime createdAt, Status status,
        Guid createdBy, List<Subtask> subtasks, string? description, Guid? recreatedFromTaskId,
        int? durationMinutes, string? recreatedFromTitle, int[]? reminderMinutes)
    {
        ReminderMinutes = reminderMinutes;
        RecreatedFromTitle = recreatedFromTitle;
        DurationMinutes = durationMinutes;
        Id = id;
        Title = title;
        Description = description;
        DueDate = dueDate;
        CreatedAt = createdAt;
        Status = status;
        CreatedBy = createdBy;
        RecreatedFromTaskId = recreatedFromTaskId;
        SubTasks = subtasks;
    }
    public Guid Id { get; private set; }
    public string Title { get; private set; }
    public string? Description { get; private set; }
    /// <summary>Start of the task.</summary>
    public DateTime DueDate { get; private set; }
    /// <summary>Optional length from DueDate; null means a plain deadline.</summary>
    public int? DurationMinutes { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public Status Status { get; private set; }
    public Guid CreatedBy { get; private set; }
    public Guid? RecreatedFromTaskId { get; private set; }
    /// <summary>Title of the overdue task this one replaced; the old task itself is deleted.</summary>
    public string? RecreatedFromTitle { get; private set; }
    /// <summary>Minutes before DueDate to remind the assignees (in the mobile app). Null: the app's default; empty: none.</summary>
    public int[]? ReminderMinutes { get; private set; }
    /// <summary>When the task becomes overdue: the end for a timed task, the moment itself for a plain one.</summary>
    public DateTime EndsAt => DueDate.AddMinutes(DurationMinutes ?? 0);
    public bool IsOverdue => Status != Status.Done && EndsAt < DateTime.UtcNow;
    public ICollection<Subtask> SubTasks { get; private set; } 

    public static ResultT<Task> Create(string title, DateTime dueDate,
        Guid createdBy, List<Subtask> subtasks, 
        string? description, Guid? recreatedFromTaskId, int? durationMinutes = null,
        string? recreatedFromTitle = null, int[]? reminderMinutes = null)
    {
        List<Error> errors = [];

        if (!AreValidReminders(reminderMinutes))
            errors.Add(TaskErrors.InvalidReminders());

        if (!IsValidDuration(durationMinutes))
            errors.Add(TaskErrors.InvalidDuration(durationMinutes!.Value));
        
        if (string.IsNullOrWhiteSpace(title) || title.Length > MAX_TITLE_LENGTH
            || title.Length < MIN_TITLE_LENGTH)
        {
            errors.Add(TaskErrors.InvalidTitle(title));
        }

        if (description != null && string.IsNullOrWhiteSpace(description) ||
            description != null && description.Length > MAX_DESCRIPTION_LENGTH)
        {
            errors.Add(TaskErrors.InvalidDescription(description));
        }

        if (dueDate < DateTime.UtcNow ||
            dueDate - DateTime.UtcNow > TimeSpan.FromDays(1095))
        {
            errors.Add(TaskErrors.InvalidDueDate(dueDate));
        }

        if (errors.Count > 0)
        {
            return ResultT<Task>.Failures(errors);
        }

        var task = new Task(
            id: Guid.NewGuid(),
            title: title,
            dueDate: dueDate,
            createdAt: DateTime.UtcNow,
            status: Status.ToDo,
            createdBy: createdBy,
            description: description,
            recreatedFromTaskId: recreatedFromTaskId,
            subtasks: subtasks,
            durationMinutes: durationMinutes,
            recreatedFromTitle: recreatedFromTitle,
            reminderMinutes: NormalizeReminders(reminderMinutes));
        
        return ResultT<Task>.Success(task);
    }

    public static Task Reconstitute(Guid id, string title, DateTime dueDate, DateTime createdAt, Status status,
        Guid createdBy, List<Subtask> subtasks, string? description, Guid? recreatedFromTaskId,
        int? durationMinutes = null, string? recreatedFromTitle = null, int[]? reminderMinutes = null)
    {
        return new Task(
            id, title, dueDate, createdAt, status, createdBy, subtasks, description, recreatedFromTaskId,
            durationMinutes, recreatedFromTitle, reminderMinutes);
    }

    private static bool AreValidReminders(int[]? minutes) =>
        minutes is null || (minutes.Length <= MAX_REMINDERS && minutes.All(m => m is >= 0 and <= MAX_REMINDER_MINUTES));

    /// <summary>Distinct, earliest reminder first.</summary>
    public static int[]? NormalizeReminders(int[]? minutes) =>
        minutes?.Distinct().OrderByDescending(m => m).ToArray();

    public static Result.Result UpdateReminders(int[] minutes) =>
        AreValidReminders(minutes)
            ? Result.Result.Success
            : Result.Result.Failures([TaskErrors.InvalidReminders()]);

    private static bool IsValidDuration(int? minutes) =>
        minutes is null or (>= MIN_DURATION_MINUTES and <= MAX_DURATION_MINUTES);

    public static Result.Result UpdateDuration(int? minutes) =>
        IsValidDuration(minutes)
            ? Result.Result.Success
            : Result.Result.Failures([TaskErrors.InvalidDuration(minutes!.Value)]);

    public static Result.Result UpdateTitle(string? title)
    {
        if(title is not null && string.IsNullOrWhiteSpace(title))
            return Result.Result.Failures([TaskErrors.InvalidTitle(title)]);
        
        return Result.Result.Success;
    }

    public static Result.Result UpdateDescription(string? description)
    {
        if (description != null && string.IsNullOrWhiteSpace(description) ||
            description != null && description.Length > MAX_DESCRIPTION_LENGTH)
            return Result.Result.Failures([TaskErrors.InvalidDescription(description)]);
        return Result.Result.Success;
    }

    public static Result.Result UpdateDueDate(DateTime? dueDate)
    {
        if (dueDate < DateTime.UtcNow ||
            dueDate - DateTime.UtcNow > TimeSpan.FromDays(365))
            return Result.Result.Failures([(TaskErrors.InvalidDueDate(dueDate.Value))]);
        return Result.Result.Success;
    }
}