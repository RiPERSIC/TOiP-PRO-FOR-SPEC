using Toir.Prof.Desktop.Services;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class IdleLockTrackerTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 7, 10, 0, 0, TimeSpan.Zero);

    [Fact]
    public void ShouldLock_LocksExactlyAfterTimeout()
    {
        var tracker = new IdleLockTracker(TimeSpan.FromSeconds(15), Start);

        Assert.False(tracker.ShouldLock(Start.AddSeconds(14)));
        Assert.False(tracker.ShouldLock(Start.AddSeconds(14.999)));
        Assert.True(tracker.ShouldLock(Start.AddSeconds(15)));
    }

    [Fact]
    public void RegisterActivity_PostponesLockAndRemainingIsClamped()
    {
        var tracker = new IdleLockTracker(TimeSpan.FromSeconds(15), Start);
        var activity = Start.AddSeconds(20);

        tracker.RegisterActivity(activity);

        Assert.Equal(activity, tracker.LastActivity);
        Assert.False(tracker.ShouldLock(activity.AddSeconds(14)));
        Assert.Equal(TimeSpan.FromSeconds(1), tracker.Remaining(activity.AddSeconds(14)));
        Assert.Equal(TimeSpan.Zero, tracker.Remaining(activity.AddMinutes(1)));
    }

    [Fact]
    public void Reset_StartsCountdownAgain()
    {
        var tracker = new IdleLockTracker(TimeSpan.FromSeconds(15), Start);
        var resetAt = Start.AddSeconds(30);

        tracker.Reset(resetAt);

        Assert.False(tracker.ShouldLock(resetAt.AddSeconds(10)));
        Assert.True(tracker.ShouldLock(resetAt.AddSeconds(15)));
    }

    [Fact]
    public void Constructor_NonPositiveTimeout_Throws()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => new IdleLockTracker(TimeSpan.Zero, Start));
        Assert.Throws<ArgumentOutOfRangeException>(() => new IdleLockTracker(TimeSpan.FromSeconds(-1), Start));
    }
}
