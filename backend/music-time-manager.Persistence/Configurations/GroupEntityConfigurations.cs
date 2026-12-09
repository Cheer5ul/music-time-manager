using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using music_time_manager.Core.Models;
using music_time_manager.Persistence.Entities;

namespace music_time_manager.Persistence.Configurations;

public class GroupEntityConfiguration : IEntityTypeConfiguration<GroupEntity>
{
    public void Configure(EntityTypeBuilder<GroupEntity> builder)
    {
        builder.HasKey(g => g.Id);
        builder.Property(g => g.Name).HasMaxLength(Group.MAX_NAME_LENGTH).IsRequired();
        // One personal list per user, enforced by the database even under concurrent requests.
        builder.HasIndex(g => g.CreatedBy).IsUnique().HasFilter("\"IsPersonal\"");

        builder.HasOne<GroupAvatarEntity>()
            .WithOne()
            .HasForeignKey<GroupAvatarEntity>(a => a.GroupId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public class GroupMemberEntityConfiguration : IEntityTypeConfiguration<GroupMemberEntity>
{
    public void Configure(EntityTypeBuilder<GroupMemberEntity> builder)
    {
        builder.HasKey(m => new { m.GroupId, m.UserId });
        builder.Property(m => m.Role).HasConversion<string>().HasMaxLength(20).IsRequired();

        builder.HasOne(m => m.Group)
            .WithMany(g => g.Members)
            .HasForeignKey(m => m.GroupId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(m => m.User)
            .WithMany()
            .HasForeignKey(m => m.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        // "My groups" looks members up by user.
        builder.HasIndex(m => m.UserId);
    }
}

public class InviteCodeEntityConfiguration : IEntityTypeConfiguration<InviteCodeEntity>
{
    public void Configure(EntityTypeBuilder<InviteCodeEntity> builder)
    {
        builder.HasKey(i => i.Id);
        builder.Property(i => i.Code).HasMaxLength(InviteCode.CODE_LENGTH).IsRequired();
        builder.HasIndex(i => i.Code).IsUnique();

        builder.HasOne(i => i.Group)
            .WithMany()
            .HasForeignKey(i => i.GroupId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
