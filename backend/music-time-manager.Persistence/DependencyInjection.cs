using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using music_time_manager.Core.Interfaces;
using music_time_manager.Persistence.Repositories;

namespace music_time_manager.Persistence;

public static class DependencyInjection
{
    public static IServiceCollection AddPersistence(this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString(nameof(MusicTimeManagerDbContext));

        if (string.IsNullOrEmpty(connectionString))
        {
            throw new InvalidOperationException(
                "Connection string is empty or null");
        }

        services.AddDbContext<MusicTimeManagerDbContext>(options =>
        {
            options.UseNpgsql(configuration.GetConnectionString(nameof(MusicTimeManagerDbContext)),
                npgsqlOptions =>
                {
                    npgsqlOptions.EnableRetryOnFailure(
                        maxRetryCount: 5,
                        maxRetryDelay: TimeSpan.FromSeconds(10),
                        errorCodesToAdd: null);
                });
        });


        services.AddScoped<IUserRepository, UserRepository>();
        services.AddScoped<ITaskRepository, TaskRepository>();
        services.AddScoped<ITelegramRepository, TelegramRepository>();
        services.AddScoped<IGroupRepository, GroupRepository>();
        services.AddScoped<IReleaseRepository, ReleaseRepository>();
        services.AddScoped<ITrackRepository, TrackRepository>();
        services.AddScoped<IFeedRepository, FeedRepository>();
        services.AddScoped<IBeatRepository, BeatRepository>();
        services.AddScoped<ILearningRepository, LearningRepository>();
        services.AddScoped<ITaskHandoffRepository, TaskHandoffRepository>();
        
        return services;
    }
}