namespace music_time_manager.Persistence.Entities;

public class BeatEntity
{
    public Guid Id { get; set; }
    public Guid GroupId { get; set; }
    public GroupEntity Group { get; set; } = null!;
    public string Title { get; set; } = string.Empty;
    public int? Bpm { get; set; }
    public string? Key { get; set; }
    public string? Comment { get; set; }
    /// <summary>Someone else's beat uploaded to be remade, not the uploader's own.</summary>
    public bool Rework { get; set; }
    public string ObjectKey { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public double DurationSeconds { get; set; }
    public float[]? Peaks { get; set; }
    public Guid UploadedBy { get; set; }
    public DateTime CreatedAt { get; set; }
    /// <summary>Null while the upload is pending: such beats are never listed.</summary>
    public DateTime? CompletedAt { get; set; }
    public Guid? TakenBy { get; set; }
    public DateTime? TakenAt { get; set; }
    public ICollection<BeatCommentEntity> Comments { get; set; } = new List<BeatCommentEntity>();
}

public class BeatCommentEntity
{
    public Guid Id { get; set; }
    public Guid BeatId { get; set; }
    public BeatEntity Beat { get; set; } = null!;
    public Guid AuthorId { get; set; }
    public string Text { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
}
