using Microsoft.EntityFrameworkCore;
using music_time_manager.Persistence.Configurations;
using music_time_manager.Persistence.Entities;

namespace music_time_manager.Persistence;

public class MusicTimeManagerDbContext : DbContext
{
    public MusicTimeManagerDbContext(DbContextOptions<MusicTimeManagerDbContext> options)
        : base(options) { }
    public MusicTimeManagerDbContext() { }

    public DbSet<UserEntity> Users { get; set; }
    public DbSet<TaskEntity> Tasks { get; set; }
    public DbSet<SubtaskEntity> Subtasks { get; set; }
    public DbSet<TaskAssigneeEntity> TaskAssignees { get; set; }
    public DbSet<SubtaskAssigneeEntity> SubtaskAssignees { get; set; }
    public DbSet<TelegramLinkEntity> TelegramLinks { get; set; }
    public DbSet<TelegramLinkTokenEntity> TelegramLinkTokens { get; set; }
    public DbSet<GroupEntity> Groups { get; set; }
    public DbSet<UserAvatarEntity> UserAvatars { get; set; }
    public DbSet<GroupAvatarEntity> GroupAvatars { get; set; }
    public DbSet<GroupMemberEntity> GroupMembers { get; set; }
    public DbSet<InviteCodeEntity> InviteCodes { get; set; }
    public DbSet<ReleaseEntity> Releases { get; set; }
    public DbSet<TrackEntity> Tracks { get; set; }
    public DbSet<TrackVersionEntity> TrackVersions { get; set; }
    public DbSet<TrackCommentEntity> TrackComments { get; set; }
    public DbSet<FeedPostEntity> FeedPosts { get; set; }
    public DbSet<FeedMediaEntity> FeedMedia { get; set; }
    public DbSet<FeedLikeEntity> FeedLikes { get; set; }
    public DbSet<FeedCommentEntity> FeedComments { get; set; }
    public DbSet<RefreshTokenEntity> RefreshTokens { get; set; }
    public DbSet<EmailCodeEntity> EmailCodes { get; set; }
    public DbSet<BeatEntity> Beats { get; set; }
    public DbSet<BeatCommentEntity> BeatComments { get; set; }
    public DbSet<TaskHandoffEntity> TaskHandoffs { get; set; }
    public DbSet<LearningSectionEntity> LearningSections { get; set; }
    public DbSet<LearningStepEntity> LearningSteps { get; set; }
    public DbSet<LearningVideoEntity> LearningVideos { get; set; }
    public DbSet<LearningEditorEntity> LearningEditors { get; set; }
    public DbSet<LearningSectionAvatarEntity> LearningSectionAvatars { get; set; }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfiguration(new UserEntityConfiguration());
        modelBuilder.ApplyConfiguration(new TaskEntityConfiguration());
        modelBuilder.ApplyConfiguration(new SubtaskEntityConfiguration());
        modelBuilder.ApplyConfiguration(new TaskAssigneeEntityConfiguration());
        modelBuilder.ApplyConfiguration(new SubtaskAssigneeEntityConfiguration());
        modelBuilder.ApplyConfiguration(new TelegramLinkEntityConfiguration());
        modelBuilder.ApplyConfiguration(new TelegramLinkTokenEntityConfiguration());
        modelBuilder.ApplyConfiguration(new GroupEntityConfiguration());
        modelBuilder.Entity<UserAvatarEntity>(b =>
        {
            b.HasKey(a => a.UserId);
            b.Property(a => a.ContentType).HasMaxLength(30).IsRequired();
        });
        modelBuilder.Entity<GroupAvatarEntity>(b =>
        {
            b.HasKey(a => a.GroupId);
            b.Property(a => a.ContentType).HasMaxLength(30).IsRequired();
        });
        modelBuilder.Entity<RefreshTokenEntity>(b =>
        {
            b.HasKey(t => t.Id);
            b.Property(t => t.TokenHash).HasMaxLength(64).IsRequired();
            b.HasIndex(t => t.TokenHash).IsUnique();
            b.HasOne(t => t.User).WithMany().HasForeignKey(t => t.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<EmailCodeEntity>(b =>
        {
            b.HasKey(c => new { c.Email, c.Purpose });
            b.Property(c => c.Email).HasMaxLength(music_time_manager.Core.Models.EmailRules.MAX_LENGTH);
            b.Property(c => c.Purpose).HasConversion<string>().HasMaxLength(20);
            b.Property(c => c.CodeHash).HasMaxLength(100).IsRequired();
        });
        modelBuilder.ApplyConfiguration(new GroupMemberEntityConfiguration());
        modelBuilder.ApplyConfiguration(new InviteCodeEntityConfiguration());
        modelBuilder.Entity<ReleaseEntity>(b =>
        {
            b.HasKey(r => r.Id);
            b.Property(r => r.Title).HasMaxLength(music_time_manager.Core.Models.ReleaseRules.MAX_TITLE_LENGTH).IsRequired();
            b.HasOne(r => r.Group).WithMany().HasForeignKey(r => r.GroupId).OnDelete(DeleteBehavior.Cascade);
            b.HasIndex(r => new { r.GroupId, r.ReleaseDate });
        });
        modelBuilder.Entity<TrackEntity>(b =>
        {
            b.HasKey(t => t.Id);
            b.Property(t => t.Title).HasMaxLength(music_time_manager.Core.Models.TrackRules.MAX_TITLE_LENGTH).IsRequired();
            b.HasOne(t => t.Release).WithMany().HasForeignKey(t => t.ReleaseId).OnDelete(DeleteBehavior.Cascade);
            b.HasIndex(t => new { t.GroupId, t.ReleaseId, t.Position });
        });
        modelBuilder.Entity<TrackVersionEntity>(b =>
        {
            b.HasKey(v => v.Id);
            b.Property(v => v.ObjectKey).HasMaxLength(300).IsRequired();
            b.Property(v => v.FileName).HasMaxLength(200).IsRequired();
            b.Property(v => v.ContentType).HasMaxLength(50).IsRequired();
            b.HasOne(v => v.Track).WithMany(t => t.Versions).HasForeignKey(v => v.TrackId).OnDelete(DeleteBehavior.Cascade);
            // Two finished uploads of one track never share a number.
            b.HasIndex(v => new { v.TrackId, v.Number }).IsUnique();
        });
        modelBuilder.Entity<TrackCommentEntity>(b =>
        {
            b.HasKey(c => c.Id);
            b.Property(c => c.Text).HasMaxLength(music_time_manager.Core.Models.TrackRules.MAX_COMMENT_LENGTH).IsRequired();
            b.Property(c => c.Kind).HasConversion<string>().HasMaxLength(20).IsRequired();
            b.HasOne(c => c.Version).WithMany(v => v.Comments).HasForeignKey(c => c.VersionId).OnDelete(DeleteBehavior.Cascade);
            b.HasOne(c => c.Parent).WithMany().HasForeignKey(c => c.ParentId).OnDelete(DeleteBehavior.Cascade);
            b.HasIndex(c => c.VersionId);
        });
        modelBuilder.Entity<FeedPostEntity>(b =>
        {
            b.HasKey(p => p.Id);
            b.Property(p => p.Text).HasMaxLength(music_time_manager.Core.Models.FeedRules.MAX_TEXT_LENGTH).IsRequired();
            b.HasIndex(p => p.PublishedAt);
            b.HasIndex(p => new { p.AuthorId, p.PublishedAt });
        });
        modelBuilder.Entity<FeedMediaEntity>(b =>
        {
            b.HasKey(f => f.Id);
            b.Property(f => f.Kind).HasConversion<string>().HasMaxLength(10).IsRequired();
            b.Property(f => f.ObjectKey).HasMaxLength(200).IsRequired();
            b.Property(f => f.ContentType).HasMaxLength(30).IsRequired();
            b.Property(f => f.FileName).HasMaxLength(music_time_manager.Core.Models.FeedRules.MAX_FILE_NAME);
            b.HasOne(f => f.Post).WithMany(p => p.Media).HasForeignKey(f => f.PostId).OnDelete(DeleteBehavior.Cascade);
            b.HasIndex(f => f.PostId);
        });
        modelBuilder.Entity<FeedLikeEntity>(b =>
        {
            // One like per user and post.
            b.HasKey(l => new { l.PostId, l.UserId });
            b.HasOne(l => l.Post).WithMany(p => p.Likes).HasForeignKey(l => l.PostId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<FeedCommentEntity>(b =>
        {
            b.HasKey(c => c.Id);
            b.Property(c => c.Text).HasMaxLength(music_time_manager.Core.Models.FeedRules.MAX_COMMENT_LENGTH).IsRequired();
            b.HasOne(c => c.Post).WithMany(p => p.Comments).HasForeignKey(c => c.PostId).OnDelete(DeleteBehavior.Cascade);
            b.HasIndex(c => new { c.PostId, c.CreatedAt });
        });

        modelBuilder.Entity<LearningSectionEntity>(b =>
        {
            b.HasKey(s => s.Id);
            b.Property(s => s.Title).HasMaxLength(music_time_manager.Core.Models.LearningRules.MAX_TITLE_LENGTH).IsRequired();
        });
        modelBuilder.Entity<LearningStepEntity>(b =>
        {
            b.HasKey(s => s.Id);
            b.Property(s => s.Title).HasMaxLength(music_time_manager.Core.Models.LearningRules.MAX_TITLE_LENGTH).IsRequired();
            b.Property(s => s.Description).HasMaxLength(music_time_manager.Core.Models.LearningRules.MAX_DESCRIPTION_LENGTH);
            b.HasOne(s => s.Section).WithMany(x => x.Steps).HasForeignKey(s => s.SectionId).OnDelete(DeleteBehavior.Cascade);
            b.HasIndex(s => new { s.SectionId, s.Position });
        });
        modelBuilder.Entity<LearningVideoEntity>(b =>
        {
            b.HasKey(v => v.Id);
            b.Property(v => v.Title).HasMaxLength(music_time_manager.Core.Models.LearningRules.MAX_TITLE_LENGTH).IsRequired();
            b.Property(v => v.Url).HasMaxLength(music_time_manager.Core.Models.LearningRules.MAX_URL_LENGTH).IsRequired();
            b.Property(v => v.BackupUrl).HasMaxLength(music_time_manager.Core.Models.LearningRules.MAX_URL_LENGTH);
            b.HasOne(v => v.Step).WithMany(x => x.Videos).HasForeignKey(v => v.StepId).OnDelete(DeleteBehavior.Cascade);
            b.HasIndex(v => new { v.StepId, v.Position });
        });
        modelBuilder.Entity<LearningSectionAvatarEntity>(b =>
        {
            b.HasKey(a => a.SectionId);
            b.Property(a => a.ContentType).HasMaxLength(30).IsRequired();
            b.HasOne<LearningSectionEntity>().WithOne().HasForeignKey<LearningSectionAvatarEntity>(a => a.SectionId)
                .OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<LearningEditorEntity>(b =>
        {
            b.HasKey(e => e.UserId);
            b.HasOne(e => e.User).WithMany().HasForeignKey(e => e.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<BeatEntity>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Title).HasMaxLength(music_time_manager.Core.Models.TrackRules.MAX_TITLE_LENGTH).IsRequired();
            b.Property(x => x.Key).HasMaxLength(3);
            b.Property(x => x.Comment).HasMaxLength(music_time_manager.Core.Models.BeatRules.MAX_COMMENT_LENGTH);
            b.Property(x => x.ObjectKey).HasMaxLength(200).IsRequired();
            b.Property(x => x.FileName).HasMaxLength(music_time_manager.Core.Models.FeedRules.MAX_FILE_NAME).IsRequired();
            b.Property(x => x.ContentType).HasMaxLength(30).IsRequired();
            b.HasOne(x => x.Group).WithMany().HasForeignKey(x => x.GroupId).OnDelete(DeleteBehavior.Cascade);
            b.HasIndex(x => new { x.GroupId, x.CompletedAt });
        });
        modelBuilder.Entity<BeatCommentEntity>(b =>
        {
            b.HasKey(c => c.Id);
            b.Property(c => c.Text).HasMaxLength(music_time_manager.Core.Models.BeatRules.MAX_DISCUSSION_LENGTH).IsRequired();
            b.HasOne(c => c.Beat).WithMany(x => x.Comments).HasForeignKey(c => c.BeatId).OnDelete(DeleteBehavior.Cascade);
            b.HasIndex(c => new { c.BeatId, c.CreatedAt });
        });

        modelBuilder.Entity<TaskHandoffEntity>(b =>
        {
            b.HasKey(h => h.Id);
            b.Property(h => h.Kind).HasConversion<string>().HasMaxLength(10).IsRequired();
            b.Property(h => h.State).HasConversion<string>().HasMaxLength(10).IsRequired();
            // History goes with the task.
            b.HasOne(h => h.Task).WithMany().HasForeignKey(h => h.TaskId).OnDelete(DeleteBehavior.Cascade);
            b.HasIndex(h => new { h.TaskId, h.CreatedAt });
            b.HasIndex(h => h.ToUserId);
            b.HasIndex(h => h.FromUserId);
        });

        base.OnModelCreating(modelBuilder);
    }
}