using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class SettingsViewModel : PageViewModel
{
    private readonly IApiClient _api;
    private readonly SessionService _session;

    public SettingsViewModel(IApiClient api, SessionService session)
    {
        _api = api;
        _session = session;
    }

    public override string Title => "Настройки";

    public string BaseUrl => _session.BaseUrl;
    public string UserName => _session.User?.FullName ?? "—";
    public string Email => _session.User?.Email ?? "—";
    public string RoleLabel => _session.User?.RoleLabel ?? "—";
    public string WorkshopLabel => _session.User?.WorkshopId is { } w ? $"Цех {w}" : "Все цеха";
    public string AppVersion => "1.0.0";
    public string TokenNote => "Токены хранятся только в памяти и очищаются при выходе.";

    [ObservableProperty]
    private string connectionStatus = "Проверка не выполнялась";

    [RelayCommand]
    private async Task CheckConnectionAsync()
    {
        if (IsBusy)
            return;
        IsBusy = true;
        try
        {
            var user = await _api.GetMeAsync();
            ConnectionStatus = $"Сервер доступен · {user.FullName} · {user.RoleLabel}";
            StatusMessage = "Соединение установлено";
            ErrorMessage = null;
        }
        catch (ApiException ex)
        {
            ConnectionStatus = "Сервер недоступен";
            ErrorMessage = ex.UserMessage;
        }
        finally
        {
            IsBusy = false;
        }
    }
}
