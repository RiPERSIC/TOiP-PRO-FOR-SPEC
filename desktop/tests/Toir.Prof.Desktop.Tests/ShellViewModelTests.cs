using Avalonia.Headless.XUnit;
using Microsoft.Extensions.DependencyInjection;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class ShellViewModelTests
{
    private static (ShellViewModel Shell, FakeApiClient Api) Create()
    {
        var api = new FakeApiClient();
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User()));
        var services = new ServiceCollection();
        services.AddSingleton(new ToastService());
        var shell = new ShellViewModel(services.BuildServiceProvider(), api, session, new NavigationService());
        return (shell, api);
    }

    [Fact]
    public void CheckIdle_locks_after_timeout_and_activity_postpones_it()
    {
        var (shell, _) = Create();
        shell.NotifyActivity();

        shell.CheckIdle(DateTimeOffset.Now.AddMinutes(4).AddSeconds(59));
        Assert.False(shell.IsLocked);

        shell.CheckIdle(DateTimeOffset.Now.AddMinutes(5).AddSeconds(1));
        Assert.True(shell.IsLocked);
        Assert.False(shell.IsProfileMenuOpen);
        Assert.Equal("Блокировка через 5 минут бездействия", shell.IdleTimeoutLabel);
    }

    [AvaloniaFact]
    public async Task Unlock_with_invalid_password_keeps_session_locked()
    {
        var (shell, api) = Create();
        shell.LockSessionCommand.Execute(null);
        api.Errors["LoginAsync"] = new ApiException(401, "Неверный пароль", "UNAUTHORIZED");
        shell.UnlockPassword = "wrong-password";

        await shell.UnlockCommand.ExecuteAsync(null);

        Assert.True(shell.IsLocked);
        Assert.Equal("Неверный пароль", shell.UnlockError);
        Assert.True(shell.HasUnlockError);
        Assert.False(shell.IsUnlocking);
    }

    [AvaloniaFact]
    public async Task Unlock_with_valid_password_clears_lock_and_shows_toast()
    {
        var (shell, api) = Create();
        shell.LockSessionCommand.Execute(null);
        shell.UnlockPassword = "toir2027";

        await shell.UnlockCommand.ExecuteAsync(null);

        Assert.False(shell.IsLocked);
        Assert.Contains("LoginAsync", api.Calls);
        Assert.True(shell.IsToastVisible);
        Assert.Equal("Сессия разблокирована", shell.ToastMessage);
    }

    [AvaloniaFact]
    public void Toast_is_visible_until_dismissed()
    {
        var (shell, _) = Create();

        shell.ShowToast("Готово", false);
        Assert.True(shell.IsToastVisible);
        Assert.Equal("Готово", shell.ToastMessage);

        shell.DismissToastCommand.Execute(null);
        Assert.False(shell.IsToastVisible);
    }
}
