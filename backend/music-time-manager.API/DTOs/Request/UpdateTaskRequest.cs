namespace music_time_manager.Application.DTOs;

public record UpdateTaskRequest(
    string? Title,
    string? Description,
    DateTime? DueDate,
    // 0 removes the duration; null leaves it unchanged.
    int? DurationMinutes = null,
    // Null leaves the reminders unchanged; an empty list turns them off.
    int[]? ReminderMinutes = null);