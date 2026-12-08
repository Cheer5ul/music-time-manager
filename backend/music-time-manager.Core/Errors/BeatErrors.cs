namespace music_time_manager.Core.Errors;

public static class BeatErrors
{
    private static class Codes
    {
        public const string InvalidTitle = "Beat.InvalidTitle";
        public const string InvalidBpm = "Beat.InvalidBpm";
        public const string InvalidKey = "Beat.InvalidKey";
        public const string InvalidComment = "Beat.InvalidComment";
        public const string InvalidFile = "Beat.InvalidFile";
        public const string TooManyBeats = "Beat.TooManyBeats";
        public const string NotFound = "Beat.NotFound";
        public const string AlreadyTaken = "Beat.AlreadyTaken";
        public const string NotTaker = "Beat.NotTaker";
        public const string InvalidMessage = "Beat.InvalidMessage";
        public const string MessageNotFound = "Beat.MessageNotFound";
        public const string NotMessageAuthor = "Beat.NotMessageAuthor";
    }

    public static Error InvalidTitle(int max) =>
        new(Codes.InvalidTitle, $"A beat needs a title up to {max} characters.", ErrorType.Validation);

    public static Error InvalidBpm(int min, int max) =>
        new(Codes.InvalidBpm, $"BPM must be between {min} and {max}.", ErrorType.Validation);

    public static Error InvalidKey() =>
        new(Codes.InvalidKey, "Unknown key.", ErrorType.Validation);

    public static Error InvalidComment(int max) =>
        new(Codes.InvalidComment, $"A beat comment can be up to {max} characters.", ErrorType.Validation);

    public static Error InvalidFile(long maxMegabytes) =>
        new(Codes.InvalidFile, $"Upload an audio file up to {maxMegabytes} MB.", ErrorType.Validation);

    public static Error TooManyBeats(int max) =>
        new(Codes.TooManyBeats, $"A project can have at most {max} beats.", ErrorType.Validation);

    public static Error NotFound(Guid id) =>
        new(Codes.NotFound, $"Beat with id {id} does not exist.", ErrorType.NotFound);

    public static Error AlreadyTaken() =>
        new(Codes.AlreadyTaken, "Someone has already taken this beat.", ErrorType.Conflict);

    public static Error NotTaker() =>
        new(Codes.NotTaker, "Only the one who took the beat or its author can free it.", ErrorType.Forbidden);

    public static Error InvalidMessage(int max) =>
        new(Codes.InvalidMessage, $"A comment needs text up to {max} characters.", ErrorType.Validation);

    public static Error MessageNotFound(Guid id) =>
        new(Codes.MessageNotFound, $"Comment with id {id} does not exist.", ErrorType.NotFound);

    public static Error NotMessageAuthor() =>
        new(Codes.NotMessageAuthor, "Only the comment's author or the beat's uploader can delete it.",
            ErrorType.Forbidden);
}
