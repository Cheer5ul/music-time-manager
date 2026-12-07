namespace music_time_manager.Core.Errors;

public static class TaskErrors
{
    private static class Codes
    {
        public const string InvalidTitle = "Task.InvalidTitle";
        public const string InvalidDescription = "Task.InvalidDescription";
        public const string InvalidDueDate = "Task.InvalidDueDate";
        public const string InvalidDuration = "Task.InvalidDuration";
        public const string InvalidReminders = "Task.InvalidReminders";
        public const string DoesNotExist = "Task.DoesNotExist";
        public const string MustHaveAtLeastOneAssignee = "Task.MustHaveAtLeastOneAssignee";
        public const string AssigneeNotInGroup = "Task.AssigneeNotInGroup";
    }
    public static Error InvalidTitle(string title) =>
        new Error(Codes.InvalidTitle,
            $"Title '{title}' is invalid.",
            ErrorType.Validation);
    public static Error InvalidDescription(string description) =>
        new Error(Codes.InvalidDescription,
                $"Description '{description}' is invalid.",
                ErrorType.Validation);
    public static Error InvalidDueDate(DateTime dueDate) =>
        new Error(Codes.InvalidDueDate,
            $"DueDate '{dueDate}' is invalid.",
            ErrorType.Validation);

    public static Error InvalidDuration(int minutes) =>
        new Error(Codes.InvalidDuration,
            $"Duration '{minutes}' minutes is invalid.",
            ErrorType.Validation);

    public static Error InvalidReminders() =>
        new Error(Codes.InvalidReminders,
            "Up to 5 reminders, each from 0 minutes to 4 weeks before the task.",
            ErrorType.Validation);

    public static Error DoesNotExist(Guid id) =>
        new Error(Codes.DoesNotExist,
            $"Task with id {id} does not exist.",
            ErrorType.NotFound);
    public static Error MustHaveAtLeastOneAssignee() =>
        new Error(Codes.MustHaveAtLeastOneAssignee,
            $"Task must have at least one assignee.",
            ErrorType.DomainInvariantViolation);
    public static Error AssigneeNotInGroup(Guid userId) =>
        new Error(Codes.AssigneeNotInGroup,
            $"User {userId} is not a member of this group.",
            ErrorType.Validation);
}