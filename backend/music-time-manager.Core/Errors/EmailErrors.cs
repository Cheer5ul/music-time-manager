namespace music_time_manager.Core.Errors;

public static class EmailErrors
{
    public static Error Invalid() =>
        new("Email.Invalid", "Email address is invalid.", ErrorType.Validation);

    public static Error AlreadyUsed() =>
        new("Email.AlreadyUsed", "Another account already uses this email.", ErrorType.Conflict);

    public static Error WrongCode() =>
        new("Email.WrongCode", "The code is wrong or has expired.", ErrorType.Validation);

    public static Error CodeRecentlySent() =>
        new("Email.CodeRecentlySent", "Wait a minute before asking for another code; at most 5 codes a day.",
            ErrorType.Conflict);

    public static Error SendFailed() =>
        new("Email.SendFailed", "The email could not be sent. Try again later.", ErrorType.Unavailable);
}
