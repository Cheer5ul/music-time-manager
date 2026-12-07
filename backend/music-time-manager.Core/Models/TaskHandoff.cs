namespace music_time_manager.Core.Models;

/// <summary>Drop: the assignee cannot do the task and anyone in the project may take it. Offer: handed to one member.</summary>
public enum HandoffKind { Drop, Offer }

/// <summary>Accepted means taken (drop) or accepted (offer); Declined and Cancelled only happen to offers.</summary>
public enum HandoffState { Open, Accepted, Declined, Cancelled }

/// <summary>One step in a task's handoff history. ToUserId is the target of an offer, or who took a dropped task.</summary>
public record TaskHandoffRow(
    Guid Id, Guid TaskId, string TaskTitle, Guid GroupId, string GroupName,
    HandoffKind Kind, HandoffState State,
    Guid FromUserId, string FromName, Guid? ToUserId, string? ToName,
    DateTime CreatedAt, DateTime? ResolvedAt,
    // Whether the viewer can act on it: accept or decline an offer, or take a dropped task.
    bool CanRespond);
