using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using music_time_manager.Persistence.Entities;
using Task = music_time_manager.Core.Models.Task;

namespace music_time_manager.Persistence.Configurations;

public class TaskEntityConfiguration : IEntityTypeConfiguration<TaskEntity>
{
    public void Configure(EntityTypeBuilder<TaskEntity> builder)
    {
        builder.HasKey(task => task.Id);

        builder.Property(task => task.Title)
            .HasMaxLength(Task.MAX_TITLE_LENGTH)
            .IsRequired();

        builder.Property(task => task.Description)
            .HasMaxLength(Task.MAX_DESCRIPTION_LENGTH);

        builder.Property(task => task.DueDate)
            .IsRequired();

        builder.Property(task => task.CreatedAt)
            .IsRequired();

        builder.Property(task => task.Status)
            .HasConversion<string>()
            .HasMaxLength(50)
            .IsRequired();

        builder.Property(task => task.CreatedBy)
            .IsRequired();

        builder.Property(task => task.RecreatedFromTaskId);

        builder.Property(task => task.RecreatedFromTitle)
            .HasMaxLength(Task.MAX_TITLE_LENGTH);

        builder.HasOne(task => task.RecreatedFromTask)
            .WithMany(task => task.RecreatedTasks)
            .HasForeignKey(task => task.RecreatedFromTaskId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasOne(task => task.Group)
            .WithMany()
            .HasForeignKey(task => task.GroupId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(task => task.Release)
            .WithMany(release => release.Steps)
            .HasForeignKey(task => task.ReleaseId)
            .OnDelete(DeleteBehavior.Cascade);

        // Every task query filters by group; most also sort or filter by due date.
        builder.HasIndex(task => new { task.GroupId, task.DueDate });
    }
}