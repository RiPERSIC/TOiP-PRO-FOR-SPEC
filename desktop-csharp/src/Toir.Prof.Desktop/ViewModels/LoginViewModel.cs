using System.Net.Mail;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class LoginViewModel : ViewModelBase
{
    private readonly IApiClient _api;
    private readonly AppSettings _settings;

    public LoginViewModel(IApiClient api, AppSettings settings)
    {
        _api = api;
        _settings = settings;
        _settings.Load();
        ApiUrl = _settings.BaseUrl;
        Email = _settings.LastEmail ?? "";
        RememberUrl = _settings.RememberUrl;
    }

    public event Action? LoggedIn;

    [ObservableProperty]
    private string apiUrl = AppSettings.DefaultBaseUrl;

    [ObservableProperty]
    private string email = "";

    [ObservableProperty]
    private string password = "";

    [ObservableProperty]
    private bool showPassword;

    [ObservableProperty]
    private bool rememberUrl = true;

    public char PasswordChar => ShowPassword ? '\0' : '●';

    public string PasswordToggleLabel => ShowPassword ? "Скрыть" : "Показать";

    public string AppVersion => "1.0.0";

    partial void OnShowPasswordChanged(bool value)
    {
        OnPropertyChanged(nameof(PasswordChar));
        OnPropertyChanged(nameof(PasswordToggleLabel));
    }

    [RelayCommand]
    private void TogglePassword() => ShowPassword = !ShowPassword;

    [RelayCommand]
    private async Task LoginAsync()
    {
        if (IsBusy)
            return;
        ClearMessages();

        string apiUrl;
        try
        {
            apiUrl = AppSettings.NormalizeBaseUrl(ApiUrl);
        }
        catch (FormatException ex)
        {
            ErrorMessage = ex.Message;
            return;
        }

        var email = Email.Trim();
        if (!MailAddress.TryCreate(email, out var parsed) || parsed.Address != email || !parsed.Host.Contains('.'))
        {
            ErrorMessage = "Введите корректный email, например master@example.ru";
            return;
        }
        if (Password.Length < 8)
        {
            ErrorMessage = "Пароль должен содержать не менее 8 символов";
            return;
        }

        IsBusy = true;
        try
        {
            await _api.LoginAsync(apiUrl, email, Password, CancellationToken.None);
            _settings.BaseUrl = apiUrl;
            _settings.LastEmail = email;
            _settings.RememberUrl = RememberUrl;
            _settings.TrySave();
            Password = "";
            LoggedIn?.Invoke();
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.StatusCode == 0 ? ex.UserMessage : ex.Message;
        }
        catch (Exception)
        {
            ErrorMessage = "Не удалось выполнить вход. Повторите попытку.";
        }
        finally
        {
            IsBusy = false;
        }
    }
}
