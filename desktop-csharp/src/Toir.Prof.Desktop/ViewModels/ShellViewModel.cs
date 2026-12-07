using System.Collections.ObjectModel;
using Avalonia.Media;
using Avalonia.Threading;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Microsoft.Extensions.DependencyInjection;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class ShellViewModel : ViewModelBase
{
    private readonly IServiceProvider _services;
    private readonly IApiClient _api;
    private readonly SessionService _session;
    private readonly INavigationService _navigation;
    private string _lastRoute = "dashboard";
    private string? _lastId;

    public ShellViewModel(
        IServiceProvider services,
        IApiClient api,
        SessionService session,
        INavigationService navigation)
    {
        _services = services;
        _api = api;
        _session = session;
        _navigation = navigation;

        MenuItems =
        [
            new("dashboard", "Дашборд", Open),
            new("work-orders", "Заявки", Open),
            new("equipment", "Оборудование", Open),
            new("schedule", "График ТО", Open),
            new("materials", "Материалы", Open),
            new("brigades", "Бригады", Open),
            new("users", "Пользователи", Open, User?.Role == "admin"),
            new("workshops", "Цеха", Open, User?.Role == "admin"),
            new("reports", "Отчёты", Open),
            new("notifications", "Уведомления", Open),
            new("audit", "Аудит", Open, User?.Role is "admin" or "manager"),
            new("settings", "Настройки", Open)
        ];

        _navigation.NavigateRequested += OnNavigationRequested;
        _session.SessionExpired += OnSessionExpired;

        var workshop = string.IsNullOrWhiteSpace(User?.WorkshopId) ? "Все цеха" : $"Цех {User.WorkshopId}";
        WorkshopLabel = workshop;
    }

    public ObservableCollection<MenuItemViewModel> MenuItems { get; }

    public event Action? LogoutRequested;

    public User? User => _session.User;
    public string UserName => User?.FullName ?? "Пользователь";
    public string RoleLabel => User?.RoleLabel ?? "";
    public string Initials => User?.Initials ?? "?";
    public string AppVersion => "1.0.0";

    [ObservableProperty]
    private string workshopLabel = "";

    [ObservableProperty]
    private PageViewModel? currentPage;

    [ObservableProperty]
    private string pageTitle = "Дашборд";

    [ObservableProperty]
    private bool isOnline = true;

    [ObservableProperty]
    private bool isRefreshing;

    public string ConnectionLabel => IsOnline ? "Сервер доступен" : "Нет связи";

    public IBrush ConnectionBrush => IsOnline
        ? new SolidColorBrush(Color.Parse("#176B4D"))
        : new SolidColorBrush(Color.Parse("#B42318"));

    partial void OnIsOnlineChanged(bool value)
    {
        OnPropertyChanged(nameof(ConnectionLabel));
        OnPropertyChanged(nameof(ConnectionBrush));
    }

    public async Task InitializeAsync()
    {
        try
        {
            var workshops = await _api.GetWorkshopsAsync();
            var workshop = workshops.FirstOrDefault(x => x.Id == User?.WorkshopId);
            if (workshop is not null)
                WorkshopLabel = workshop.ShortName ?? workshop.Name;
            IsOnline = true;
        }
        catch (ApiException ex)
        {
            IsOnline = ex.StatusCode != 0;
        }
        await NavigateAsync("dashboard");
    }

    public async Task NavigateAsync(string route, string? id = null)
    {
        if (!IsRouteAllowed(route))
            route = "dashboard";

        PageViewModel? page = route switch
        {
            "dashboard" => _services.GetRequiredService<DashboardViewModel>(),
            "work-orders" => _services.GetRequiredService<WorkOrdersViewModel>(),
            "work-order" => _services.GetRequiredService<WorkOrderDetailViewModel>(),
            "equipment" => _services.GetRequiredService<EquipmentViewModel>(),
            "equipment-detail" => _services.GetRequiredService<EquipmentDetailViewModel>(),
            "schedule" => _services.GetRequiredService<ScheduleViewModel>(),
            "materials" => _services.GetRequiredService<MaterialsViewModel>(),
            "brigades" => _services.GetRequiredService<BrigadesViewModel>(),
            "users" => _services.GetRequiredService<UsersViewModel>(),
            "workshops" => _services.GetRequiredService<WorkshopsViewModel>(),
            "reports" => _services.GetRequiredService<ReportsViewModel>(),
            "notifications" => _services.GetRequiredService<NotificationsViewModel>(),
            "audit" => _services.GetRequiredService<AuditViewModel>(),
            "settings" => _services.GetRequiredService<SettingsViewModel>(),
            _ => null
        };
        if (page is null)
            return;

        if (page is IParameterizedPage parameterized)
            parameterized.Parameter = id;

        _lastRoute = route;
        _lastId = id;
        CurrentPage = page;
        PageTitle = page.Title;
        SetSelected(route);
        ClearMessages();

        IsBusy = true;
        try
        {
            await page.LoadAsync();
            IsOnline = true;
        }
        catch (ApiException ex)
        {
            IsOnline = ex.StatusCode != 0;
            ErrorMessage = ex.UserMessage;
            page.ErrorMessage = ex.UserMessage;
        }
        catch (Exception)
        {
            IsOnline = false;
            ErrorMessage = "Не удалось загрузить раздел. Проверьте соединение и повторите.";
            page.ErrorMessage = ErrorMessage;
        }
        finally
        {
            IsBusy = false;
        }
    }

    [RelayCommand]
    private async Task RefreshAsync()
    {
        if (IsRefreshing)
            return;
        IsRefreshing = true;
        try
        {
            await NavigateAsync(_lastRoute, _lastId);
        }
        finally
        {
            IsRefreshing = false;
        }
    }

    [RelayCommand]
    private async Task LogoutAsync()
    {
        if (IsBusy)
            return;
        IsBusy = true;
        try
        {
            await _api.LogoutAsync();
        }
        catch (Exception)
        {
            // Локальная сессия очищается в любом случае.
        }
        finally
        {
            IsBusy = false;
            _session.Clear();
            LogoutRequested?.Invoke();
        }
    }

    public void Dispose()
    {
        _navigation.NavigateRequested -= OnNavigationRequested;
        _session.SessionExpired -= OnSessionExpired;
    }

    private void Open(string route) => _navigation.Navigate(route);

    private void OnNavigationRequested(string route, string? id) => _ = NavigateAsync(route, id);

    private void OnSessionExpired()
    {
        Dispatcher.UIThread.Post(() =>
        {
            if (!_session.IsAuthenticated)
                LogoutRequested?.Invoke();
        });
    }

    private bool IsRouteAllowed(string route) => route switch
    {
        "users" or "workshops" => User?.Role == "admin",
        "audit" => User?.Role is "admin" or "manager",
        _ => true
    };

    private void SetSelected(string route)
    {
        foreach (var item in MenuItems)
            item.IsSelected = item.Route == route ||
                (route == "work-order" && item.Route == "work-orders") ||
                (route == "equipment-detail" && item.Route == "equipment");
    }
}
