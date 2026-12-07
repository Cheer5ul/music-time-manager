namespace music_time_manager.Core.Errors;

public static class BeatErrors
{
    private static class Codes
    {
        public const string InvalidTitle = "Beat.InvalidTitle";
        public const string InvalidBpm = "Beat.InvalidBpm";
        public const string InvalidKey = "Beat.InvalidKey";
        public const string InvalidFile = "Beat.InvalidFile";
        public const string TooManyBeats = "Beat.TooManyBeats";
        public const string NotFound = "Beat.NotFound";
        public const string AlreadyTaken = "Beat.AlreadyTaken";
        public const string NotTaker = "Beat.NotTaker";
    }

    public static Error InvalidTitle(int max) =>
        new(Codes.InvalidTitle, $"A beat needs a title up to {max} characters.", ErrorType.Validation);

    public static Error InvalidBpm(int min, int max) =>
        new(Codes.InvalidBpm, $"BPM must be between {min} and {max}.", ErrorType.Validation);

    public static Error InvalidKey() =>
        new(Codes.InvalidKey, "Unknown key.", ErrorType.Validation);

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
}
