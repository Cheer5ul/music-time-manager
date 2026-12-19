namespace music_time_manager.Core.Models;

/// <summary>
/// Release and Track: new in one of my projects. Note and Praise: a mark on a track I added.
/// BeatComment: a message under a beat I uploaded.
/// </summary>
public enum ActivityKind { Release, Track, Note, Praise, BeatComment }

/// <summary>
/// Something another member did that the viewer hears about. Read straight from the releases, tracks and
/// comments themselves, so deleting the thing also takes it out of the notifications.
/// </summary>
/// <param name="Title">The release, track or beat it is about.</param>
/// <param name="Text">The comment, for Note, Praise and BeatComment.</param>
public record ActivityRow(
    Guid Id, ActivityKind Kind, Guid GroupId, string GroupName, Guid? ReleaseId, string? ReleaseTitle,
    string Title, string? Text, double? StartSeconds, double? EndSeconds,
    Guid ActorId, string ActorName, DateTime CreatedAt);
