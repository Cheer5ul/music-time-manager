using System.ComponentModel.DataAnnotations;

namespace music_time_manager.Application.DTOs;

public record EmailRequest([Required] string Email);

/// <summary>Password is needed only to replace an email that is already attached.</summary>
public record SetEmailRequest([Required] string Email, [Required] string Code, string? CurrentPassword);

public record DataRequest([Required] string Text);

public record ResetPasswordRequest([Required] string Email, [Required] string Code, [Required] string NewPassword);
