using System.ComponentModel.DataAnnotations;

namespace music_time_manager.Application.DTOs;

public record RegisterUserRequest(
    [Required] string Username,
    [Required] string Password,
    // Optional: phones with an older app version do not send it, their users are asked after signing in.
    string? Email = null,
    string? EmailCode = null); 