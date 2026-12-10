using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.Models;
using System.Collections.ObjectModel;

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
    public bool CanExchangeOneC => _session.User?.Role is "admin" or "engineer";
    public ObservableCollection<OneCHistory> OneCHistory { get; } = [];

    [ObservableProperty]
    private string oneCStatus = "Обмен ещё не выполнялся";

    public override async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        if (CanExchangeOneC) await RefreshOneCAsync();
    }

    [RelayCommand]
    private async Task RefreshOneCAsync()
    {
        if (!CanExchangeOneC || IsBusy) return;
        IsBusy = true;
        try { await ReadOneC(); ErrorMessage = null; }
        catch (ApiException ex) { ErrorMessage = ex.UserMessage; }
        finally { IsBusy = false; }
    }

    private async Task ReadOneC()
    {
        var state = await _api.GetOneCStatusAsync();
        OneCStatus = (state.Configured ? "1С подключалась к API" : "Откройте обработку ТОиР в 1С и выполните обмен") + $" · в очереди: {state.Pending}";
        OneCHistory.Clear();
        foreach (var item in state.History) OneCHistory.Add(item);
    }

    [RelayCommand]
    private async Task SyncOneCAsync()
    {
        if (!CanExchangeOneC || IsBusy) return;
        IsBusy = true;
        ErrorMessage = null;
        try
        {
            var result = await _api.SyncOneCAsync();
            await ReadOneC();
            OneCStatus = $"{result.Message} · отправлено: {result.Sent}, получено: {result.Received}, в очереди: {result.Pending}";
            StatusMessage = OneCStatus;
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            OneCStatus = "Ошибка обмена. Данные не потеряны; повторите попытку.";
            // Read the persisted failure log without concealing the original error.
            try { var state = await _api.GetOneCStatusAsync(); OneCHistory.Clear(); foreach (var item in state.History) OneCHistory.Add(item); }
            catch (ApiException) { }
        }
        finally { IsBusy = false; }
    }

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
