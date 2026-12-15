namespace music_time_manager.Core.Errors;

public static class LearningErrors
{
    private static class Codes
    {
        public const string InvalidTitle = "Learning.InvalidTitle";
        public const string InvalidDescription = "Learning.InvalidDescription";
        public const string InvalidUrl = "Learning.InvalidUrl";
        public const string TooMany = "Learning.TooMany";
        public const string InvalidOrder = "Learning.InvalidOrder";
        public const string NotFound = "Learning.NotFound";
        public const string CannotEdit = "Learning.CannotEdit";
        public const string UserNotFound = "Learning.UserNotFound";
    }

    public static Error InvalidTitle(string title) =>
        new(Codes.InvalidTitle, $"Title '{title}' is invalid.", ErrorType.Validation);

    public static Error InvalidDescription() =>
        new(Codes.InvalidDescription, "The description is too long.", ErrorType.Validation);

    public static Error InvalidUrl(string url) =>
        new(Codes.InvalidUrl, $"'{url}' is not a YouTube, Rutube or VK video link.", ErrorType.Validation);

    public static Error TooMany(int max) =>
        new(Codes.TooMany, $"At most {max} items fit here.", ErrorType.Validation);

    public static Error InvalidOrder() =>
        new(Codes.InvalidOrder, "The order must list every item exactly once.", ErrorType.Validation);

    public static Error NotFound(Guid id) =>
        new(Codes.NotFound, $"Learning item with id {id} does not exist.", ErrorType.NotFound);

    public static Error CannotEdit() =>
        new(Codes.CannotEdit, "Only the admin and the people the admin allows edit the learning section.",
            ErrorType.Forbidden);

    public static Error UserNotFound(Guid id) =>
        new(Codes.UserNotFound, $"User with id {id} does not exist.", ErrorType.NotFound);
}
