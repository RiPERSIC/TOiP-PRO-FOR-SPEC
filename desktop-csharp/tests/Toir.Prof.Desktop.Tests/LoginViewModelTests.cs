using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class LoginViewModelTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "toir-tests-" + Guid.NewGuid().ToString("N"));
    private readonly FakeApiClient _api = new();

    private LoginViewModel CreateViewModel()
    {
        Directory.CreateDirectory(_directory);
        return new LoginViewModel(_api, new AppSettings(Path.Combine(_directory, "settings.json")));
    }

    [Fact]
    public async Task Invalid_url_is_rejected_without_api_call()
    {
        var viewModel = CreateViewModel();
        viewModel.ApiUrl = "ftp://example.ru/api";
        viewModel.Email = "master@example.ru";
        viewModel.Password = "toir2027";

        await viewModel.LoginCommand.ExecuteAsync(null);

        Assert.Contains("http", viewModel.ErrorMessage);
        Assert.Empty(_api.Calls);
    }

    [Fact]
    public async Task Invalid_email_and_short_password_are_rejected()
    {
        var viewModel = CreateViewModel();
        viewModel.ApiUrl = "http://127.0.0.1:8000/api/v1";
        viewModel.Email = "not-an-email";
        viewModel.Password = "toir2027";

        await viewModel.LoginCommand.ExecuteAsync(null);
        Assert.Contains("email", viewModel.ErrorMessage, StringComparison.OrdinalIgnoreCase);

        viewModel.Email = "master@example.ru";
        viewModel.Password = "short";
        await viewModel.LoginCommand.ExecuteAsync(null);
        Assert.Contains("8", viewModel.ErrorMessage);
        Assert.Empty(_api.Calls);
    }

    [Fact]
    public async Task Successful_login_raises_event_and_saves_server_address()
    {
        var viewModel = CreateViewModel();
        var loggedIn = false;
        viewModel.LoggedIn += () => loggedIn = true;
        viewModel.ApiUrl = "http://127.0.0.1:18000/api/v1/";
        viewModel.Email = "admin@toir-prof.ru";
        viewModel.Password = "toir2027";

        await viewModel.LoginCommand.ExecuteAsync(null);

        Assert.True(loggedIn);
        Assert.Null(viewModel.ErrorMessage);
        Assert.Equal("", viewModel.Password);
        Assert.Equal("http://127.0.0.1:18000/api/v1", _api.LastBaseUrl);
        Assert.True(File.Exists(Path.Combine(_directory, "settings.json")));
        var saved = new AppSettings(Path.Combine(_directory, "settings.json"));
        saved.Load();
        Assert.Equal("http://127.0.0.1:18000/api/v1", saved.BaseUrl);
        Assert.Equal("admin@toir-prof.ru", saved.LastEmail);
    }

    [Fact]
    public async Task Api_error_is_shown_to_user()
    {
        _api.Errors["LoginAsync"] = new ApiException(401, "Неверный email или пароль", "UNAUTHORIZED");
        var viewModel = CreateViewModel();
        viewModel.ApiUrl = "http://127.0.0.1:8000/api/v1";
        viewModel.Email = "admin@toir-prof.ru";
        viewModel.Password = "wrong-password";

        await viewModel.LoginCommand.ExecuteAsync(null);

        Assert.Contains("Неверный email или пароль", viewModel.ErrorMessage);
        Assert.False(viewModel.IsBusy);
    }

    [Fact]
    public void Password_toggle_switches_mask_and_label()
    {
        var viewModel = CreateViewModel();
        Assert.Equal('●', viewModel.PasswordChar);

        viewModel.TogglePasswordCommand.Execute(null);

        Assert.Equal('\0', viewModel.PasswordChar);
        Assert.Equal("Скрыть", viewModel.PasswordToggleLabel);
    }

    public void Dispose()
    {
        if (Directory.Exists(_directory))
            Directory.Delete(_directory, true);
    }
}
