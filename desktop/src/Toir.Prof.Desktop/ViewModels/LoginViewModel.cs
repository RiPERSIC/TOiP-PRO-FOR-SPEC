using System.ComponentModel;
using System.Net.Mail;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class LoginViewModel : ViewModelBase
{
    private readonly IApiClient _api;
    private readonly AppSettings _settings;
    private readonly IDialogService? _dialogs;
    private readonly TokenStore? _tokens;
    private readonly SessionService? _session;

    public LoginViewModel(
        IApiClient api,
        AppSettings settings,
        IDialogService? dialogs = null,
        TokenStore? tokens = null,
        SessionService? session = null)
    {
        _api = api;
        _settings = settings;
        _dialogs = dialogs;
        _tokens = tokens;
        _session = session;
        _settings.Load();
        ApiUrl = _settings.BaseUrl;
        Email = _settings.LastEmail ?? "";
        RememberUrl = _settings.RememberUrl;
        RememberMe = _tokens?.HasSession == true;
        PropertyChanged += (_, e) =>
        {
            if (e.PropertyName == nameof(IsBusy))
                OnPropertyChanged(nameof(LoginButtonText));
        };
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

    [ObservableProperty]
    private bool rememberMe;

    [ObservableProperty]
    private bool isRestoring;

    public char PasswordChar => ShowPassword ? '\0' : '●';

    public string PasswordToggleLabel => ShowPassword ? "Скрыть" : "Показать";

    public string AppVersion => "1.0.0";

    public string LoginButtonText => IsBusy ? "Вход…" : "Войти";

    public bool IsNotRestoring => !IsRestoring;

    partial void OnShowPasswordChanged(bool value)
    {
        OnPropertyChanged(nameof(PasswordChar));
        OnPropertyChanged(nameof(PasswordToggleLabel));
    }

    protected override void OnPropertyChanged(PropertyChangedEventArgs e)
    {
        base.OnPropertyChanged(e);
        if (e.PropertyName == nameof(IsBusy))
            OnPropertyChanged(nameof(LoginButtonText));
    }

    [RelayCommand]
    private void TogglePassword() => ShowPassword = !ShowPassword;

    [RelayCommand]
    private async Task ForgotPasswordAsync()
    {
        if (_dialogs is null)
            return;
        await _dialogs.ShowMessageAsync(
            "Восстановление пароля",
            "Для восстановления пароля обратитесь к администратору системы",
            "Закрыть");
    }

    /// <summary>Пробует восстановить сохранённую сессию (DPAPI) при запуске.</summary>
    public async Task<bool> TryRestoreAsync()
    {
        if (_tokens is null || _session is null)
            return false;

        var saved = _tokens.Load();
        if (saved is null)
            return false;

        IsRestoring = true;
        try
        {
            var baseUrl = AppSettings.NormalizeBaseUrl(saved.BaseUrl);
            _session.Restore(baseUrl, saved.Result);
            var user = await _api.GetMeAsync();
            ApiUrl = baseUrl;
            Email = user.Email;
            RememberMe = true;
            RememberUrl = true;
            _settings.BaseUrl = baseUrl;
            _settings.LastEmail = user.Email;
            StatusMessage = "Сессия восстановлена";
            LoggedIn?.Invoke();
            return true;
        }
        catch (ApiException ex) when (ex.StatusCode is 401 or 403)
        {
            _tokens.Clear();
            _session.Clear();
            ErrorMessage = "Срок действия сохранённой сессии истёк. Войдите снова.";
            return false;
        }
        catch (ApiException ex)
        {
            // Сеть или сервер недоступны: сохранённые токены не удаляем.
            ErrorMessage = ex.StatusCode >= 500
                ? "Сервер временно недоступен. Попробуйте позже"
                : "Не удалось восстановить сессию. Войдите вручную.";
            return false;
        }
        catch (Exception ex)
        {
            DesktopLog.Warn("Ошибка восстановления сессии", ex);
            ErrorMessage = "Не удалось восстановить сессию. Войдите вручную.";
            return false;
        }
        finally
        {
            IsRestoring = false;
        }
    }

    [RelayCommand]
    private async Task LoginAsync()
    {
        if (IsBusy || IsRestoring)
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
            if (_session is not null)
                _session.RememberMe = RememberMe;

            var result = await _api.LoginAsync(apiUrl, email, Password, CancellationToken.None);
            if (RememberMe && _session is null)
                _tokens?.Save(apiUrl, result);
            else if (!RememberMe)
                _tokens?.Clear();

            _settings.BaseUrl = apiUrl;
            _settings.LastEmail = email;
            _settings.RememberUrl = RememberUrl;
            _settings.TrySave();
            Password = "";
            LoggedIn?.Invoke();
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.StatusCode switch
            {
                401 => "Неверный email или пароль",
                >= 500 => "Сервер временно недоступен. Попробуйте позже",
                0 => "Ошибка соединения с сервером. Проверьте доступность сети",
                _ => ex.Message
            };
            DesktopLog.Warn("Ошибка входа", ex);
        }
        catch (Exception ex)
        {
            ErrorMessage = "Не удалось выполнить вход. Повторите попытку.";
            DesktopLog.Error("Неожиданная ошибка входа", ex);
        }
        finally
        {
            IsBusy = false;
        }
    }
}
