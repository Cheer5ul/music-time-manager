namespace music_time_manager.Application.DTOs;

public record TaskRequest(
    string Title, DateTime DueDate,
    string? Description,
    int? DurationMinutes = null,
    // Minutes before the task; null leaves it to the mobile app's default.
    int[]? ReminderMinutes = null);
    
