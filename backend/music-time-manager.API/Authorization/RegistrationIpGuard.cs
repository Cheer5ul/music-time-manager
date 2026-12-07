using System.Net;
using System.Net.Sockets;
using Microsoft.Extensions.Caching.Memory;

namespace music_time_manager.API.Authorization;

/// <summary>
/// Caps the accounts created from one IP per day: a burst of sign-ups from one address is a bot.
/// Only registration is blocked, never login: a whole band on one Wi-Fi must keep working.
/// </summary>
/// <remarks>
/// shortcut: counts live in memory, so a restart resets them and each instance counts alone;
/// move them to the users table if the API ever runs on more than one instance.
/// </remarks>
public sealed class RegistrationIpGuard(IMemoryCache cache, IConfiguration config)
{
    private sealed class Window
    {
        public int Count;
        public DateTimeOffset Until;
    }

    private static readonly TimeSpan Period = TimeSpan.FromDays(1);
    private readonly bool _enabled = config.GetValue("RateLimiting:Enabled", true);
    private readonly int _limit = config.GetValue("RateLimiting:RegistrationsPerIpPerDay", 5);

    /// <summary>Cache key for a client: IPv6 is keyed by its /64, which one home or phone gets whole.</summary>
    public static string Key(IPAddress? ip)
    {
        if (ip is null) return "register-ip:unknown";
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (ip.AddressFamily == AddressFamily.InterNetworkV6)
        {
            // Keying the full address would let a client rotate through its 2^64 addresses.
            var bytes = ip.GetAddressBytes();
            Array.Clear(bytes, 8, 8);
            ip = new IPAddress(bytes);
        }
        return $"register-ip:{ip}";
    }

    /// <summary>How long this IP must wait before it may register again; null when it may now.</summary>
    public TimeSpan? BlockedFor(IPAddress? ip)
    {
        if (!_enabled || !cache.TryGetValue(Key(ip), out Window? window) || window!.Count < _limit) return null;
        return window.Until - DateTimeOffset.UtcNow;
    }

    /// <summary>Counts an account created from this IP. The first one starts the day-long window.</summary>
    public void Record(IPAddress? ip)
    {
        if (!_enabled) return;
        var window = cache.GetOrCreate(Key(ip), entry =>
        {
            var until = DateTimeOffset.UtcNow + Period;
            entry.AbsoluteExpiration = until;
            return new Window { Until = until };
        })!;
        Interlocked.Increment(ref window.Count);
    }
}
