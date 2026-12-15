using Microsoft.EntityFrameworkCore;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Persistence.Entities;
using Task = System.Threading.Tasks.Task;

namespace music_time_manager.Persistence.Repositories;

public class LearningRepository(MusicTimeManagerDbContext db) : ILearningRepository
{
    public Task<List<LearningSection>> GetAll(CancellationToken ct) =>
        db.LearningSections.AsNoTracking()
            .OrderBy(s => s.Position).ThenBy(s => s.CreatedAt)
            .Select(s => new LearningSection(s.Id, s.Title, s.AvatarVersion,
                s.Steps.OrderBy(st => st.Position)
                    .Select(st => new LearningStep(st.Id, st.Title, st.Description,
                        st.Videos.OrderBy(v => v.Position)
                            .Select(v => new LearningVideo(v.Id, v.Title, v.Url, v.BackupUrl))
                            .ToList()))
                    .ToList()))
            .AsSplitQuery()
            .ToListAsync(ct);

    public Task<bool> CanEdit(Guid userId, CancellationToken ct) =>
        db.Users.AnyAsync(u => u.Id == userId
                               && (u.IsSiteAdmin || db.LearningEditors.Any(e => e.UserId == userId)), ct);

    public Task<List<Guid>> GetEditors(CancellationToken ct) =>
        db.LearningEditors.AsNoTracking().Select(e => e.UserId).ToListAsync(ct);

    public async Task<bool> SetEditor(Guid userId, bool canEdit, CancellationToken ct)
    {
        if (!await db.Users.AnyAsync(u => u.Id == userId, ct)) return false;
        var exists = await db.LearningEditors.AnyAsync(e => e.UserId == userId, ct);
        if (canEdit && !exists) db.LearningEditors.Add(new LearningEditorEntity { UserId = userId });
        if (!canEdit && exists) await db.LearningEditors.Where(e => e.UserId == userId).ExecuteDeleteAsync(ct);
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<int?> CountChildren(LearningLevel level, Guid? parentId, CancellationToken ct) => level switch
    {
        LearningLevel.Section => await db.LearningSections.CountAsync(ct),
        LearningLevel.Step => await db.LearningSections.AnyAsync(s => s.Id == parentId, ct)
            ? await db.LearningSteps.CountAsync(s => s.SectionId == parentId, ct)
            : null,
        _ => await db.LearningSteps.AnyAsync(s => s.Id == parentId, ct)
            ? await db.LearningVideos.CountAsync(v => v.StepId == parentId, ct)
            : null,
    };

    public async Task AddSection(Guid id, string title, CancellationToken ct)
    {
        var last = await db.LearningSections.MaxAsync(s => (int?)s.Position, ct) ?? -1;
        db.LearningSections.Add(new LearningSectionEntity
            { Id = id, Title = title, Position = last + 1, CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync(ct);
    }

    public async Task AddStep(Guid sectionId, Guid id, string title, string? description, CancellationToken ct)
    {
        var last = await db.LearningSteps.Where(s => s.SectionId == sectionId)
            .MaxAsync(s => (int?)s.Position, ct) ?? -1;
        db.LearningSteps.Add(new LearningStepEntity
            { Id = id, SectionId = sectionId, Title = title, Description = description, Position = last + 1 });
        await db.SaveChangesAsync(ct);
    }

    public async Task AddVideo(Guid stepId, Guid id, string title, string url, string? backupUrl, CancellationToken ct)
    {
        var last = await db.LearningVideos.Where(v => v.StepId == stepId)
            .MaxAsync(v => (int?)v.Position, ct) ?? -1;
        db.LearningVideos.Add(new LearningVideoEntity
            { Id = id, StepId = stepId, Title = title, Url = url, BackupUrl = backupUrl, Position = last + 1 });
        await db.SaveChangesAsync(ct);
    }

    public async Task<bool> UpdateSection(Guid id, string title, CancellationToken ct) =>
        await db.LearningSections.Where(s => s.Id == id)
            .ExecuteUpdateAsync(u => u.SetProperty(s => s.Title, title), ct) > 0;

    public async Task<bool> UpdateStep(Guid id, string title, string? description, CancellationToken ct) =>
        await db.LearningSteps.Where(s => s.Id == id)
            .ExecuteUpdateAsync(u => u
                .SetProperty(s => s.Title, title)
                .SetProperty(s => s.Description, description), ct) > 0;

    public async Task<bool> UpdateVideo(Guid id, string title, string url, string? backupUrl, CancellationToken ct) =>
        await db.LearningVideos.Where(v => v.Id == id)
            .ExecuteUpdateAsync(u => u
                .SetProperty(v => v.Title, title)
                .SetProperty(v => v.Url, url)
                .SetProperty(v => v.BackupUrl, backupUrl), ct) > 0;

    public async Task<long?> SetSectionAvatar(Guid id, byte[] data, string contentType, CancellationToken ct)
    {
        var version = DateTime.UtcNow.Ticks;
        var found = false;
        var strategy = db.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            found = await db.LearningSections.Where(s => s.Id == id)
                .ExecuteUpdateAsync(u => u.SetProperty(s => s.AvatarVersion, version), ct) > 0;
            if (!found) return;
            await db.LearningSectionAvatars.Where(a => a.SectionId == id).ExecuteDeleteAsync(ct);
            db.LearningSectionAvatars.Add(new LearningSectionAvatarEntity { SectionId = id, Data = data, ContentType = contentType });
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        });
        db.ChangeTracker.Clear();
        return found ? version : null;
    }

    public async Task<bool> RemoveSectionAvatar(Guid id, CancellationToken ct)
    {
        await db.LearningSectionAvatars.Where(a => a.SectionId == id).ExecuteDeleteAsync(ct);
        return await db.LearningSections.Where(s => s.Id == id)
            .ExecuteUpdateAsync(u => u.SetProperty(s => s.AvatarVersion, (long?)null), ct) > 0;
    }

    public async Task<(byte[] Data, string ContentType)?> GetSectionAvatar(Guid id, CancellationToken ct)
    {
        var avatar = await db.LearningSectionAvatars.AsNoTracking()
            .Where(a => a.SectionId == id)
            .Select(a => new { a.Data, a.ContentType })
            .FirstOrDefaultAsync(ct);
        return avatar is null ? null : (avatar.Data, avatar.ContentType);
    }

    // Children go with their parent: the foreign keys cascade on delete.
    public async Task<bool> Delete(LearningLevel level, Guid id, CancellationToken ct) => level switch
    {
        LearningLevel.Section => await db.LearningSections.Where(s => s.Id == id).ExecuteDeleteAsync(ct),
        LearningLevel.Step => await db.LearningSteps.Where(s => s.Id == id).ExecuteDeleteAsync(ct),
        _ => await db.LearningVideos.Where(v => v.Id == id).ExecuteDeleteAsync(ct),
    } > 0;

    public async Task<bool> Reorder(LearningLevel level, Guid? parentId, IReadOnlyList<Guid> ids, CancellationToken ct)
    {
        List<ILearningItem> items = level switch
        {
            LearningLevel.Section => [..await db.LearningSections.ToListAsync(ct)],
            LearningLevel.Step => [..await db.LearningSteps.Where(s => s.SectionId == parentId).ToListAsync(ct)],
            _ => [..await db.LearningVideos.Where(v => v.StepId == parentId).ToListAsync(ct)],
        };
        if (items.Count != ids.Count || ids.Distinct().Count() != ids.Count) return false;

        var byId = items.ToDictionary(i => i.Id);
        for (var i = 0; i < ids.Count; i++)
        {
            if (!byId.TryGetValue(ids[i], out var item)) return false;
            item.Position = i;
        }
        await db.SaveChangesAsync(ct);
        return true;
    }
}
