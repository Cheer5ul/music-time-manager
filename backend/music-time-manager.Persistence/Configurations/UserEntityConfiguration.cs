using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using music_time_manager.Core.Models;
using music_time_manager.Persistence.Entities;

namespace music_time_manager.Persistence.Configurations;

public class UserEntityConfiguration : IEntityTypeConfiguration<UserEntity>
{
    public void Configure(EntityTypeBuilder<UserEntity> builder)
    {
        builder.HasKey(user => user.Id);

        builder.Property(user => user.UserName)
            .HasColumnName(nameof(UserEntity.UserName))
            .HasMaxLength(User.MAX_USERNAME_LENGTH)
            .IsRequired();

        builder.Property(user => user.PasswordHash)
            .HasColumnName(nameof(UserEntity.PasswordHash))
            .IsRequired();

        builder.Property(user => user.Status)
            .HasConversion<string>()
            .HasMaxLength(20)
            .IsRequired();

        builder.HasIndex(user => user.Status);

        builder.Property(user => user.Email).HasMaxLength(EmailRules.MAX_LENGTH);
        builder.HasIndex(user => user.Email).IsUnique();
        builder.Property(user => user.ConsentVersion).HasMaxLength(20);

        builder.HasOne<UserAvatarEntity>()
            .WithOne(a => a.User)
            .HasForeignKey<UserAvatarEntity>(a => a.UserId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}