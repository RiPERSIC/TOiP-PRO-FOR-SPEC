namespace Toir.Prof.Desktop.Services;

/// <summary>Чистый расчёт бездействия: используется таймером ShellViewModel и тестами.</summary>
public sealed class IdleLockTracker
{
    public IdleLockTracker(TimeSpan timeout, DateTimeOffset now)
    {
        if (timeout <= TimeSpan.Zero)
            throw new ArgumentOutOfRangeException(nameof(timeout));
        Timeout = timeout;
        LastActivity = now;
    }

    public TimeSpan Timeout { get; }

    public DateTimeOffset LastActivity { get; private set; }

    public void RegisterActivity(DateTimeOffset now)
    {
        if (now > LastActivity)
            LastActivity = now;
    }

    public bool ShouldLock(DateTimeOffset now) => now - LastActivity >= Timeout;

    public TimeSpan Remaining(DateTimeOffset now)
    {
        var remaining = Timeout - (now - LastActivity);
        return remaining > TimeSpan.Zero ? remaining : TimeSpan.Zero;
    }

    public void Reset(DateTimeOffset now) => LastActivity = now;
}
