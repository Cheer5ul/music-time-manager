namespace music_time_manager.Core.Errors;

public static class HandoffErrors
{
    private static class Codes
    {
        public const string NotAssignee = "Handoff.NotAssignee";
        public const string TaskDone = "Handoff.TaskDone";
        public const string NoOneElse = "Handoff.NoOneElse";
        public const string InvalidTarget = "Handoff.InvalidTarget";
        public const string AlreadyOffered = "Handoff.AlreadyOffered";
        public const string NotFound = "Handoff.NotFound";
        public const string Stale = "Handoff.Stale";
    }

    public static Error NotAssignee() =>
        new(Codes.NotAssignee, "Only an assignee of the task can hand it off.", ErrorType.Forbidden);

    public static Error TaskDone() =>
        new(Codes.TaskDone, "The task is already done.", ErrorType.Conflict);

    public static Error NoOneElse() =>
        new(Codes.NoOneElse, "There is no one else in this project to take the task.", ErrorType.Validation);

    public static Error InvalidTarget() =>
        new(Codes.InvalidTarget, "Hand the task to another project member who is not on it yet.", ErrorType.Validation);

    public static Error AlreadyOffered() =>
        new(Codes.AlreadyOffered, "The task is already waiting for an answer from another member.", ErrorType.Conflict);

    public static Error NotFound(Guid id) =>
        new(Codes.NotFound, $"Handoff '{id}' was not found or is not yours to answer.", ErrorType.NotFound);

    public static Error Stale() =>
        new(Codes.Stale, "This handoff is no longer valid: the task changed meanwhile.", ErrorType.Conflict);
}
