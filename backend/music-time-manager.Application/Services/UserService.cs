using System.Security.Cryptography;
using System.Text;
using music_time_manager.Application.Interfaces.Services;
using music_time_manager.Core.Errors;
using music_time_manager.Core.Errors.User;
using music_time_manager.Core.Interfaces;
using music_time_manager.Core.Models;
using music_time_manager.Core.Result;
using music_time_manager.Infrastructure;
using music_time_manager.Persistence.Repositories;

namespace music_time_manager.Application.Services;

public class UserService : IUserService
{
    private readonly IUserRepository _userRepository;
    private readonly IPasswordHasher _passwordHasher;
    private readonly IJwtProvider _jwtProvider;
    private readonly ITelegramNotificationSender _tgNotificationSender;
    private readonly IGroupRepository _groupRepository;
    private readonly IEmailSender _emailSender;
    private static string? _dummyHash;

    public UserService(IUserRepository userRepository,
        IPasswordHasher passwordHasher,
        IJwtProvider jwtProvider,
        ITelegramNotificationSender tgNotificationSender,
        IGroupRepository groupRepository,
        IEmailSender emailSender)
    {
        _emailSender = emailSender;
        _groupRepository = groupRepository;
        _tgNotificationSender = tgNotificationSender;
        _userRepository = userRepository;
        _passwordHasher = passwordHasher;
        _jwtProvider = jwtProvider;
    }

    public async Task<Result> Create(string username, string password, string? email, string? emailCode,
        string? consentVersion, CancellationToken ct = default)
    {
        var isNameUsed = await _userRepository.GetByUsername(username, ct);
        if (isNameUsed != null) return Result.Failures([UserErrors.NameAlreadyUsed(username)]);

        var validatePassword = User.ValidatePassword(password);
        if(validatePassword.IsFailure) return Result.Failures(validatePassword.Errors);

        var passwordHash = _passwordHasher.Generate(password);

        var address = EmailRules.Normalize(email);
        if (email is not null && address is null) return Result.Failures([EmailErrors.Invalid()]);

        if (consentVersion is not null && !User.IsKnownConsent(consentVersion))
            return Result.Failures([UserErrors.UnknownConsent()]);

        var user = User.Create(username, passwordHash, address, consentVersion);
        if(user.IsFailure) return Result.Failures(user.Errors);

        // Last check: a taken username must not use up the code.
        if (address is not null)
        {
            var confirmed = await ConfirmNewEmail(address, emailCode, ct);
            if (confirmed.IsFailure) return confirmed;
        }

        await _userRepository.Create(user.Value!, ct);

        await _tgNotificationSender.NotifySiteAdminsAsync(new BotText(
            $"Новый пользователь «{username}» ждёт одобрения.",
            $"New user '{username}' is waiting for approval."), ct);

        return Result.Success;
    }

    public async Task<ResultT<AuthTokens>> Login(string username, string password, string? consentVersion, CancellationToken ct = default)
    {
        var user = await _userRepository.GetByUsername(username, ct);
        if (user == null)
        {
            // Hash anyway so response time does not reveal which usernames exist.
            _dummyHash ??= _passwordHasher.Generate(Guid.NewGuid().ToString());
            _passwordHasher.Verify(password, _dummyHash);
            return ResultT<AuthTokens>.Failures([UserErrors.FailedToLogin()]);
        }

        var result = _passwordHasher.Verify(password, user.PasswordHash);

        if (result == false)
        {
            return ResultT<AuthTokens>.Failures([UserErrors.FailedToLogin()]);
        }

        // Pending users may log in: the app shows them a "waiting for approval" screen.
        if (user.Status is UserStatus.Rejected or UserStatus.Banned)
        {
            return ResultT<AuthTokens>.Failures([UserErrors.AccessDenied()]);
        }

        // Only after the password: strangers must not learn anything about the account.
        if (user.ConsentedAt is null && consentVersion is not null)
        {
            if (consentVersion == "") return ResultT<AuthTokens>.Failures([UserErrors.ConsentRequired()]);
            if (!User.IsKnownConsent(consentVersion)) return ResultT<AuthTokens>.Failures([UserErrors.UnknownConsent()]);
            await _userRepository.SetConsent(user.Id, consentVersion, ct);
        }

        return ResultT<AuthTokens>.Success(await IssueTokens(user, ct));
    }

    public async Task<AuthTokens?> Refresh(string refreshToken, CancellationToken ct = default)
    {
        var userId = await _userRepository.UseRefreshToken(HashToken(refreshToken), ct);
        if (userId is null) return null;

        var user = await _userRepository.GetById(userId.Value, ct);
        if (user is null || user.Status is UserStatus.Rejected or UserStatus.Banned) return null;

        return await IssueTokens(user, ct);
    }

    public System.Threading.Tasks.Task Logout(string refreshToken, CancellationToken ct = default) =>
        _userRepository.RevokeRefreshToken(HashToken(refreshToken), ct);

    public async Task<AuthTokens?> RestartSessions(Guid userId, CancellationToken ct = default)
    {
        await _userRepository.RevokeRefreshTokens(userId, ct);
        var user = await _userRepository.GetById(userId, ct);
        return user is null ? null : await IssueTokens(user, ct);
    }

    private static readonly TimeSpan RefreshLifetime = TimeSpan.FromDays(60);

    private async Task<AuthTokens> IssueTokens(User user, CancellationToken ct)
    {
        var refreshToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var expiresAt = DateTime.UtcNow.Add(RefreshLifetime);
        await _userRepository.AddRefreshToken(user.Id, HashToken(refreshToken), expiresAt, ct);
        return new AuthTokens(_jwtProvider.GenerateToken(user), refreshToken, expiresAt);
    }

    private static string HashToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

    public async Task<ResultT<User>> GetByUsername(string username, CancellationToken ct = default)
    {
        var user = await _userRepository.GetByUsername(username, ct);

        if (user == null) return ResultT<User>.Failures([UserErrors.DoesNotExist(username)]);

        return ResultT<User>.Success(user);
    }

    public async Task<ResultT<User>> GetById(Guid id, CancellationToken ct = default)
    {
        var user = await _userRepository.GetById(id, ct);
        if(user == null) return ResultT<User>.Failures([UserErrors.DoesNotExist()]);

        return ResultT<User>.Success(user);
    }

    public async Task<ResultT<(int CompletedCount, int MissedCound)>> GetStats(Guid groupId, Guid userId, CancellationToken ct = default)
    {
        // Stats only for members of this group: outsiders look like they do not exist.
        if (await _groupRepository.GetRole(groupId, userId, ct) is null)
            return ResultT<(int CompletedCount, int MissedCound)>.Failures([GroupErrors.MemberNotFound(userId)]);

        var stats = await _userRepository.GetStats(groupId, userId, ct);

        return ResultT<(int CompletedCount, int MissedCound)>.Success(stats);
    }

    public async Task<Result> UpdateUsername(Guid id, string newUsername, CancellationToken ct = default)
    {
        var validateNewUsername = User.UpdateUsername(newUsername);
        if(validateNewUsername.IsFailure) return Result.Failures(validateNewUsername.Errors);

        var doesUserExist = await _userRepository.GetById(id, ct);
        if (doesUserExist is null) return Result.Failures([UserErrors.DoesNotExist(id)]);

        var nameOwner = await _userRepository.GetByUsername(newUsername, ct);
        if (nameOwner is not null && nameOwner.Id != id) return Result.Failures([UserErrors.NameAlreadyUsed(newUsername)]);

        await _userRepository.UpdateUsername(id, newUsername, ct);
        return Result.Success;
    }

    public async Task<Result> UpdatePassword(Guid id, string currentPassword, string newPassword, CancellationToken ct = default)
    {
        var user = await _userRepository.GetById(id, ct);
        if (user is null) return Result.Failures([UserErrors.DoesNotExist(id)]);

        var isPasswordCorrect = _passwordHasher.Verify(currentPassword,  user.PasswordHash);
        if (!isPasswordCorrect)
        {
            return Result.Failures([UserErrors.IncorrectCurrentPassword()]);
        }

        var validateNewPassword = User.ValidatePassword(newPassword);
        if(validateNewPassword.IsFailure) return Result.Failures([UserErrors.InvalidPassword()]);

        var passwordHash = _passwordHasher.Generate(newPassword);

        await _userRepository.UpdatePassword(id, passwordHash, ct);
        return Result.Success;
    }

    public async Task<Result> SendEmailCode(string email, CancellationToken ct = default)
    {
        var address = EmailRules.Normalize(email);
        if (address is null) return Result.Failures([EmailErrors.Invalid()]);

        var code = NewCode();
        if (!await _userRepository.SaveEmailCode(address, EmailCodePurpose.Confirm, _passwordHasher.Generate(code), ct))
            return Result.Failures([EmailErrors.CodeRecentlySent()]);

        if (await _emailSender.Send(address, $"TrackFlow: {code}",
                $"Код подтверждения почты: {code}\nДействует 15 минут. Если вы его не запрашивали, ничего не делайте.\n\n" +
                $"Your email confirmation code: {code}\nValid for 15 minutes. If you did not ask for it, ignore this email."))
            return Result.Success;

        // Nothing arrived, so the user may retry at once.
        await _userRepository.DeleteEmailCode(address, EmailCodePurpose.Confirm, ct);
        return Result.Failures([EmailErrors.SendFailed()]);
    }

    public async Task<Result> SendPasswordResetCode(string email, CancellationToken ct = default)
    {
        var address = EmailRules.Normalize(email);
        if (address is null) return Result.Failures([EmailErrors.Invalid()]);

        // Unknown addresses take the same path up to the email itself, so neither answers nor timing tell them apart.
        var code = NewCode();
        if (!await _userRepository.SaveEmailCode(address, EmailCodePurpose.ResetPassword, _passwordHasher.Generate(code), ct))
            return Result.Failures([EmailErrors.CodeRecentlySent()]);

        var user = await _userRepository.GetByEmail(address, ct);
        // Not awaited for the same reason; the sender logs its own failures.
        if (user is not null)
            _ = _emailSender.Send(address, $"TrackFlow: {code}",
                $"Код для нового пароля: {code}\nВаш логин: {user.UserName}\nДействует 15 минут. Если вы его не запрашивали, ничего не делайте и никому не сообщайте код.\n\n" +
                $"Your password reset code: {code}\nYour username: {user.UserName}\nValid for 15 minutes. If you did not ask for it, ignore this email and do not share the code.");
        return Result.Success;
    }

    public async Task<Result> ResetPassword(string email, string code, string newPassword, CancellationToken ct = default)
    {
        var validatePassword = User.ValidatePassword(newPassword);
        if (validatePassword.IsFailure) return validatePassword;

        var address = EmailRules.Normalize(email);
        if (address is null || !await UseCode(address, EmailCodePurpose.ResetPassword, code, ct))
            return Result.Failures([EmailErrors.WrongCode()]);

        var user = await _userRepository.GetByEmail(address, ct);
        if (user is null) return Result.Failures([EmailErrors.WrongCode()]);

        await _userRepository.UpdatePassword(user.Id, _passwordHasher.Generate(newPassword), ct);
        await _userRepository.RevokeRefreshTokens(user.Id, ct);
        return Result.Success;
    }

    public async Task<Result> SetEmail(Guid id, string email, string code, string? currentPassword, CancellationToken ct = default)
    {
        var address = EmailRules.Normalize(email);
        if (address is null) return Result.Failures([EmailErrors.Invalid()]);

        var user = await _userRepository.GetById(id, ct);
        if (user is null) return Result.Failures([UserErrors.DoesNotExist(id)]);

        // The email can reset the password, so a borrowed unlocked phone must not be enough to swap it.
        if (user.Email is not null && !_passwordHasher.Verify(currentPassword ?? "", user.PasswordHash))
            return Result.Failures([UserErrors.IncorrectCurrentPassword()]);

        var confirmed = await ConfirmNewEmail(address, code, ct);
        if (confirmed.IsFailure) return confirmed;

        await _userRepository.UpdateEmail(id, address, ct);
        return Result.Success;
    }

    private static string NewCode() => RandomNumberGenerator.GetInt32(1_000_000).ToString("D6");

    private async Task<Result> ConfirmNewEmail(string address, string? code, CancellationToken ct)
    {
        if (!await UseCode(address, EmailCodePurpose.Confirm, code, ct))
            return Result.Failures([EmailErrors.WrongCode()]);
        // Told only after the code: strangers cannot probe which addresses have accounts.
        return await _userRepository.GetByEmail(address, ct) is null
            ? Result.Success
            : Result.Failures([EmailErrors.AlreadyUsed()]);
    }

    private async Task<bool> UseCode(string address, EmailCodePurpose purpose, string? code, CancellationToken ct)
    {
        var hash = await _userRepository.TakeEmailCodeAttempt(address, purpose, ct);
        return hash is not null
               && _passwordHasher.Verify(code?.Trim() ?? "", hash)
               && await _userRepository.DeleteEmailCode(address, purpose, ct);
    }

    public async Task<Result> SendDataRequest(Guid id, string text, CancellationToken ct = default)
    {
        text = text.Trim();
        if (text.Length is 0 or > User.MAX_DATA_REQUEST_LENGTH) return Result.Failures([UserErrors.InvalidDataRequest()]);

        var user = await _userRepository.GetById(id, ct);
        if (user is null) return Result.Failures([UserErrors.DoesNotExist(id)]);

        // The law sets a deadline for the answer, so a request that reached nobody must not look sent.
        var sent = await _tgNotificationSender.TryReachSiteAdminAsync(new BotText(
            $"Запрос о персональных данных от «{user.UserName}» ({user.Email ?? "без почты"}, id {user.Id}). Ответить за 10 рабочих дней.\n\n{text}",
            $"Personal data request from '{user.UserName}' ({user.Email ?? "no email"}, id {user.Id}). Answer within 10 working days.\n\n{text}"), ct);
        return sent ? Result.Success : Result.Failures([UserErrors.DataRequestNotSent()]);
    }

    public async Task<Result> Delete(Guid id, CancellationToken ct = default)
    {
        await _userRepository.Delete(id, ct);
        return Result.Success;
    }

    public async Task<ResultT<List<User>>> GetByStatus(UserStatus? status, CancellationToken ct = default)
    {
        return ResultT<List<User>>.Success(await _userRepository.GetByStatus(status, ct));
    }

    public async Task<ResultT<long>> SetAvatar(Guid userId, byte[] data, CancellationToken ct = default)
    {
        // Trust the bytes, not the client's content type: only real images get stored.
        var contentType = data.Length is > 0 and <= User.MAX_AVATAR_BYTES ? User.DetectImageType(data) : null;
        if (contentType is null) return ResultT<long>.Failures([UserErrors.InvalidAvatar()]);

        return ResultT<long>.Success(await _userRepository.SetAvatar(userId, data, contentType, ct));
    }

    public async Task<Result> SetStatus(Guid actorId, Guid userId, UserStatus status, CancellationToken ct = default)
    {
        if (actorId == userId) return Result.Failures([UserErrors.CannotChangeOwnStatus()]);

        var user = await _userRepository.GetById(userId, ct);
        if (user is null) return Result.Failures([UserErrors.DoesNotExist(userId)]);
        if (user.IsSiteAdmin) return Result.Failures([UserErrors.CannotChangeAdminStatus()]);

        await _userRepository.UpdateStatus(userId, status, ct);
        if (status is UserStatus.Rejected or UserStatus.Banned)
            await _userRepository.RevokeRefreshTokens(userId, ct);
        return Result.Success;
    }
}
