using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using music_time_manager.Application.Interfaces.Services;

namespace music_time_manager.Tests.Infrastructure;

public sealed class FakeEmailSender : IEmailSender
{
    public ConcurrentDictionary<string, string> LastText { get; } = new();

    public Task<bool> Send(string to, string subject, string text)
    {
        if (to.StartsWith("broken")) return Task.FromResult(false);
        LastText[to] = text;
        return Task.FromResult(true);
    }

    public string CodeFor(string email) => Regex.Match(LastText[email], @"\d{6}").Value;
}
