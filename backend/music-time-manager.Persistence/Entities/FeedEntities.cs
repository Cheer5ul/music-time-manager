namespace music_time_manager.Persistence.Entities;

public class FeedPostEntity
{
    public Guid Id { get; set; }
    public Guid AuthorId { get; set; }
    public string Text { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    /// <summary>Null while its files are uploading: such posts are never listed.</summary>
    public DateTime? PublishedAt { get; set; }
    public ICollection<FeedMediaEntity> Media { get; set; } = new List<FeedMediaEntity>();
    public ICollection<FeedLikeEntity> Likes { get; set; } = new List<FeedLikeEntity>();
    public ICollection<FeedCommentEntity> Comments { get; set; } = new List<FeedCommentEntity>();
}

public class FeedMediaEntity
{
    public Guid Id { get; set; }
    public Guid PostId { get; set; }
    public FeedPostEntity Post { get; set; } = null!;
    public int Position { get; set; }
    public music_time_manager.Core.Models.MediaKind Kind { get; set; }
    public string ObjectKey { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public int Width { get; set; }
    public int Height { get; set; }
    public double DurationSeconds { get; set; }
    /// <summary>Audio only: the waveform the browser computed at upload.</summary>
    public float[]? Peaks { get; set; }
    /// <summary>Audio only: shown as the track's name in the player.</summary>
    public string? FileName { get; set; }
}

public class FeedLikeEntity
{
    public Guid PostId { get; set; }
    public FeedPostEntity Post { get; set; } = null!;
    public Guid UserId { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class FeedCommentEntity
{
    public Guid Id { get; set; }
    public Guid PostId { get; set; }
    public FeedPostEntity Post { get; set; } = null!;
    public Guid AuthorId { get; set; }
    public string Text { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
}
