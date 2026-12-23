using System.ComponentModel.DataAnnotations;

namespace music_time_manager.Application.DTOs;

public record LoginUserRequest(
    [Required] string Username,
    [Required] string Password,
    // Null: an older phone app that cannot ask for consent, let it in. Empty: the form can ask, the user has not agreed.
    string? ConsentVersion = null);