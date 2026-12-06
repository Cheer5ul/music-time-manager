namespace music_time_manager.Core.Errors;

public static class FeedErrors
{
    private static class Codes
    {
        public const string InvalidText = "Feed.InvalidText";
        public const string InvalidMedia = "Feed.InvalidMedia";
        public const string InvalidComment = "Feed.InvalidComment";
        public const string UploadMissing = "Feed.UploadMissing";
        public const string PostNotFound = "Feed.PostNotFound";
        public const string CommentNotFound = "Feed.CommentNotFound";
        public const string NotAuthor = "Feed.NotAuthor";
        public const string TooManyDrafts = "Feed.TooManyDrafts";
    }

    public static Error InvalidText(int max) =>
        new(Codes.InvalidText, $"A post needs text up to {max} characters or a photo.", ErrorType.Validation);

    public static Error InvalidMedia(int max) =>
        new(Codes.InvalidMedia,
            $"Attach up to {max} files: photos (JPEG, PNG, WebP, 5 MB), videos (MP4, WebM, MOV, 200 MB, 10 min) or music (MP3, M4A, 60 MB).",
            ErrorType.Validation);

    public static Error InvalidComment(int max) =>
        new(Codes.InvalidComment, $"A comment needs text up to {max} characters.", ErrorType.Validation);

    public static Error UploadMissing() =>
        new(Codes.UploadMissing, "A file did not reach the storage or is not what it was declared to be.",
            ErrorType.Validation);

    public static Error PostNotFound(Guid id) =>
        new(Codes.PostNotFound, $"Post with id {id} does not exist.", ErrorType.NotFound);

    public static Error CommentNotFound(Guid id) =>
        new(Codes.CommentNotFound, $"Comment with id {id} does not exist.", ErrorType.NotFound);

    public static Error NotAuthor() =>
        new(Codes.NotAuthor, "Only the author or a site admin can delete this.", ErrorType.Forbidden);

    public static Error TooManyDrafts() =>
        new(Codes.TooManyDrafts, "Other posts are still uploading. Wait for them to finish or try again in an hour.",
            ErrorType.Conflict);
}
