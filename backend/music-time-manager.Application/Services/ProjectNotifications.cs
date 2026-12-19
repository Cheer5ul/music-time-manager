using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Core.Interfaces;

namespace music_time_manager.Application.Services;

public static class ProjectNotifications
{
    /// <summary>
    /// Best effort: sends text to the members of a shared project, or only to <paramref name="onlyTo"/> while they
    /// are still a member. Never to the actor, and nothing in a personal project. text gets the actor's name.
    /// </summary>
    public static async Task NotifyProjectAsync(this ITelegramNotificationSender telegram, IGroupRepository groups,
        Guid groupId, Guid actorId, Func<string, BotText> text, Guid? onlyTo, CancellationToken ct)
    {
        if (await groups.GetForMember(groupId, actorId, ct) is not { IsPersonal: false } project) return;
        var members = await groups.GetMembers(groupId, ct);
        var to = members.Select(m => m.UserId)
            .Where(id => id != actorId && (onlyTo is null || id == onlyTo)).ToList();
        if (to.Count == 0) return;
        var actor = members.FirstOrDefault(m => m.UserId == actorId)?.Username ?? "";
        await telegram.NotifyUsersAsync(to, text(actor).InProject(project.Name), ct);
    }

    /// <summary>1:05, or 1:05–1:20 for a region: where on the track a mark sits.</summary>
    public static string Moment(double start, double? end) =>
        end is { } e ? $"{Clock(start)}–{Clock(e)}" : Clock(start);

    private static string Clock(double seconds)
    {
        var s = (int)Math.Max(0, seconds);
        return $"{s / 60}:{s % 60:00}";
    }
}
