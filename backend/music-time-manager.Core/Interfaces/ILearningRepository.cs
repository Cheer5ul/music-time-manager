using music_time_manager.Core.Models;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Core.Interfaces;

public enum LearningLevel { Section, Step, Video }

public interface ILearningRepository
{
    /// <summary>The whole catalog in order: sections, their steps, their videos.</summary>
    Task<List<LearningSection>> GetAll(CancellationToken ct);

    /// <summary>The site admin or a user the admin allowed; an approved account is checked elsewhere.</summary>
    Task<bool> CanEdit(Guid userId, CancellationToken ct);
    Task<List<Guid>> GetEditors(CancellationToken ct);
    /// <summary>False when the user does not exist.</summary>
    Task<bool> SetEditor(Guid userId, bool canEdit, CancellationToken ct);

    /// <summary>
    /// How many items sit at this level under the parent (no parent for sections);
    /// null when the parent does not exist.
    /// </summary>
    Task<int?> CountChildren(LearningLevel level, Guid? parentId, CancellationToken ct);

    /// <summary>New items go last.</summary>
    Task AddSection(Guid id, string title, CancellationToken ct);
    Task AddStep(Guid sectionId, Guid id, string title, string? description, CancellationToken ct);
    Task AddVideo(Guid stepId, Guid id, string title, string url, string? backupUrl, CancellationToken ct);

    /// <summary>False when the item does not exist.</summary>
    Task<bool> UpdateSection(Guid id, string title, CancellationToken ct);
    Task<bool> UpdateStep(Guid id, string title, string? description, CancellationToken ct);
    Task<bool> UpdateVideo(Guid id, string title, string url, string? backupUrl, CancellationToken ct);

    /// <summary>The new picture version; null when the section does not exist.</summary>
    Task<long?> SetSectionAvatar(Guid id, byte[] data, string contentType, CancellationToken ct);
    /// <summary>False when the section does not exist.</summary>
    Task<bool> RemoveSectionAvatar(Guid id, CancellationToken ct);
    Task<(byte[] Data, string ContentType)?> GetSectionAvatar(Guid id, CancellationToken ct);

    /// <summary>Removes the item with everything inside it. False when it does not exist.</summary>
    Task<bool> Delete(LearningLevel level, Guid id, CancellationToken ct);

    /// <summary>False unless ids lists every item under the parent exactly once.</summary>
    Task<bool> Reorder(LearningLevel level, Guid? parentId, IReadOnlyList<Guid> ids, CancellationToken ct);
}
