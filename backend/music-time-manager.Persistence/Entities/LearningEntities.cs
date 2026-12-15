namespace music_time_manager.Persistence.Entities;

/// <summary>A row of the learning catalog that has a place among its siblings.</summary>
public interface ILearningItem
{
    Guid Id { get; }
    int Position { get; set; }
}

public class LearningSectionEntity : ILearningItem
{
    public Guid Id { get; set; }
    public string Title { get; set; } = string.Empty;
    public int Position { get; set; }
    public DateTime CreatedAt { get; set; }
    /// <summary>Changes on every upload, so picture URLs can be cached forever. Null: no picture.</summary>
    public long? AvatarVersion { get; set; }
    public ICollection<LearningStepEntity> Steps { get; set; } = new List<LearningStepEntity>();
}

public class LearningStepEntity : ILearningItem
{
    public Guid Id { get; set; }
    public Guid SectionId { get; set; }
    public LearningSectionEntity Section { get; set; } = null!;
    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public int Position { get; set; }
    public ICollection<LearningVideoEntity> Videos { get; set; } = new List<LearningVideoEntity>();
}

public class LearningVideoEntity : ILearningItem
{
    public Guid Id { get; set; }
    public Guid StepId { get; set; }
    public LearningStepEntity Step { get; set; } = null!;
    public string Title { get; set; } = string.Empty;
    public string Url { get; set; } = string.Empty;
    public string? BackupUrl { get; set; }
    public int Position { get; set; }
}

/// <summary>Section picture bytes, apart from the sections so the catalog query stays light.</summary>
public class LearningSectionAvatarEntity
{
    public Guid SectionId { get; set; }
    public byte[] Data { get; set; } = [];
    public string ContentType { get; set; } = string.Empty;
}

/// <summary>A user the site admin allowed to edit the learning catalog. The admin can always edit it.</summary>
public class LearningEditorEntity
{
    public Guid UserId { get; set; }
    public UserEntity User { get; set; } = null!;
}
