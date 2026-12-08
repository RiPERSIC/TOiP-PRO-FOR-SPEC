using System.Collections.ObjectModel;
using System.ComponentModel;
using Avalonia.Media;
using Avalonia.Threading;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Microsoft.Extensions.DependencyInjection;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed record BreadcrumbItem(string Label, string? Route, bool IsCurrent);

public sealed partial class ShellViewModel : ViewModelBase
{
    private static readonly TimeSpan IdleTimeout = TimeSpan.FromSeconds(15);

    private readonly IServiceProvider _services;
    private readonly IApiClient _api;
    private readonly SessionService _session;
    private readonly INavigationService _navigation;
    private readonly ToastService _toast;
    private readonly TokenStore? _tokens;
    private readonly IdleLockTracker _idle = new(IdleTimeout, DateTimeOffset.Now);

    private DispatcherTimer? _toastTimer;
    private DispatcherTimer? _notificationTimer;
    private DispatcherTimer? _autoRefreshTimer;
    private DispatcherTimer? _reconnectTimer;
    private CancellationTokenSource? _navigationCts;
    private string _lastRoute = "dashboard";
    private string? _lastId;
    private string? _lastTab;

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
        _toast = services.GetService<ToastService>() ?? new ToastService();
        _tokens = services.GetService<TokenStore>();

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
        _toast.Shown += OnToastShown;

        var workshop = string.IsNullOrWhiteSpace(User?.WorkshopId) ? "Все цеха" : $"Цех {User.WorkshopId}";
        WorkshopLabel = workshop;
    }

    public ObservableCollection<MenuItemViewModel> MenuItems { get; }

    public ObservableCollection<BreadcrumbItem> Breadcrumbs { get; } = [];

    public event Action? LogoutRequested;

    public User? User => _session.User;
    public string UserName => User?.FullName ?? "Пользователь";
    public string RoleLabel => User?.RoleLabel ?? "";
    public string Initials => User?.Initials ?? "?";
    public string AppVersion => "1.0.0";
    public string BreadcrumbText => string.Join(" / ", Breadcrumbs.Select(x => x.Label));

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

    [ObservableProperty]
    private bool canRetry;

    [ObservableProperty]
    private int unreadNotifications;

    [ObservableProperty]
    private bool isProfileMenuOpen;

    [ObservableProperty]
    private bool isLocked;

    [ObservableProperty]
    private string unlockPassword = "";

    [ObservableProperty]
    private string? unlockError;

    [ObservableProperty]
    private bool isUnlocking;

    [ObservableProperty]
    private string toastMessage = "";

    [ObservableProperty]
    private bool toastIsError;

    [ObservableProperty]
    private bool isToastVisible;

    public string ConnectionLabel => IsOnline ? "Сервер доступен" : "Нет связи";

    public IBrush ConnectionBrush => IsOnline
        ? new SolidColorBrush(Color.Parse("#176B4D"))
        : new SolidColorBrush(Color.Parse("#B42318"));

    public IBrush ToastBrush => ToastIsError
        ? new SolidColorBrush(Color.Parse("#B42318"))
        : new SolidColorBrush(Color.Parse("#176B4D"));

    public bool HasUnreadNotifications => UnreadNotifications > 0;
    public string UnreadLabel => UnreadNotifications > 99 ? "99+" : UnreadNotifications.ToString();
    public bool HasUnlockError => !string.IsNullOrWhiteSpace(UnlockError);
    public string IdleTimeoutLabel => "Блокировка через 15 секунд бездействия";

    partial void OnIsOnlineChanged(bool value)
    {
        OnPropertyChanged(nameof(ConnectionLabel));
        OnPropertyChanged(nameof(ConnectionBrush));
    }

    partial void OnToastIsErrorChanged(bool value) => OnPropertyChanged(nameof(ToastBrush));

    partial void OnUnreadNotificationsChanged(int value)
    {
        OnPropertyChanged(nameof(HasUnreadNotifications));
        OnPropertyChanged(nameof(UnreadLabel));
    }

    partial void OnUnlockErrorChanged(string? value) => OnPropertyChanged(nameof(HasUnlockError));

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

        StartNotificationTimer();
        await LoadUnreadAsync();
        await NavigateAsync("dashboard");
    }

    public async Task NavigateAsync(string route, string? id = null, string? tab = null)
    {
        if (!IsRouteAllowed(route))
            route = "dashboard";

        PageViewModel? page = route switch
        {
            "dashboard" => _services.GetRequiredService<DashboardViewModel>(),
            "work-orders" => _services.GetRequiredService<WorkOrdersViewModel>(),
            "work-order-create" => _services.GetRequiredService<WorkOrdersViewModel>(),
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

        _navigationCts?.Cancel();
        _navigationCts?.Dispose();
        _navigationCts = new CancellationTokenSource();
        var token = _navigationCts.Token;

        DetachPage();
        if (page is IParameterizedPage parameterized)
            parameterized.Parameter = id;
        if (page is ITabbedPage tabbed)
            tabbed.Tab = tab;

        _lastRoute = route;
        _lastId = id;
        _lastTab = tab;
        CurrentPage = page;
        PageTitle = page.Title;
        AttachPage(page);
        SetSelected(route);
        BuildBreadcrumbs(route, page.Title);
        ClearMessages();
        CanRetry = false;
        IsProfileMenuOpen = false;

        IsBusy = true;
        try
        {
            await page.LoadAsync(token);
            IsOnline = true;
            StopReconnectTimer();
        }
        catch (OperationCanceledException)
        {
            StatusMessage = "Запрос отменён";
            ShowToast("Запрос отменён", false);
        }
        catch (ApiException ex)
        {
            IsOnline = ex.StatusCode != 0;
            ErrorMessage = ex.UserMessage;
            page.ErrorMessage = ex.UserMessage;
            CanRetry = ex.IsNetworkError;
            if (ex.IsNetworkError)
                StartReconnectTimer();
            else
                StopReconnectTimer();
            DesktopLog.Warn($"Ошибка загрузки раздела {route}", ex);
        }
        catch (Exception ex)
        {
            IsOnline = false;
            ErrorMessage = "Не удалось загрузить раздел. Проверьте соединение и повторите.";
            page.ErrorMessage = ErrorMessage;
            CanRetry = true;
            DesktopLog.Error($"Не удалось загрузить раздел {route}", ex);
        }
        finally
        {
            IsBusy = false;
            StartAutoRefresh(page);
        }

        if (route == "notifications")
            await LoadUnreadAsync();
    }

    [RelayCommand]
    private async Task RefreshAsync()
    {
        if (IsRefreshing)
            return;
        IsRefreshing = true;
        try
        {
            await NavigateAsync(_lastRoute, _lastId, _lastTab);
        }
        finally
        {
            IsRefreshing = false;
        }
    }

    [RelayCommand]
    private Task RetryAsync() => NavigateAsync(_lastRoute, _lastId, _lastTab);

    [RelayCommand]
    private void CancelRequest()
    {
        if (!IsBusy)
            return;
        _navigationCts?.Cancel();
        StatusMessage = "Запрос отменён";
        ShowToast("Запрос отменён", false);
    }

    [RelayCommand]
    private void NavigateBreadcrumb(BreadcrumbItem? item)
    {
        if (item?.Route is { } route)
            _navigation.Navigate(route);
    }

    [RelayCommand]
    private void OpenNotifications() => _navigation.Navigate("notifications");

    [RelayCommand]
    private void ToggleProfileMenu() => IsProfileMenuOpen = !IsProfileMenuOpen;

    [RelayCommand]
    private void OpenProfile()
    {
        IsProfileMenuOpen = false;
        _navigation.Navigate("settings");
    }

    [RelayCommand]
    private void OpenSettings()
    {
        IsProfileMenuOpen = false;
        _navigation.Navigate("settings");
    }

    [RelayCommand]
    private void DismissToast() => IsToastVisible = false;

    public void ShowToast(string message, bool isError)
    {
        ToastMessage = message;
        ToastIsError = isError;
        IsToastVisible = true;
        EnsureToastTimer();
        _toastTimer?.Stop();
        _toastTimer?.Start();
    }

    /// <summary>Вызывается окном при любом вводе пользователя.</summary>
    public void NotifyActivity()
    {
        if (!IsLocked)
            _idle.RegisterActivity(DateTimeOffset.Now);
    }

    /// <summary>Проверка бездействия; вызывается таймером окна раз в секунду.</summary>
    public void CheckIdle(DateTimeOffset now)
    {
        if (!IsLocked && _idle.ShouldLock(now))
            LockSession();
    }

    [RelayCommand]
    private void LockSession()
    {
        if (IsLocked)
            return;
        IsLocked = true;
        IsProfileMenuOpen = false;
        UnlockPassword = "";
        UnlockError = null;
        _autoRefreshTimer?.Stop();
        _notificationTimer?.Stop();
    }

    [RelayCommand]
    private async Task UnlockAsync()
    {
        if (IsUnlocking)
            return;
        if (string.IsNullOrWhiteSpace(UnlockPassword))
        {
            UnlockError = "Введите пароль";
            return;
        }
        var email = _session.User?.Email;
        if (string.IsNullOrWhiteSpace(email))
        {
            UnlockError = "Сессия недоступна. Войдите повторно.";
            return;
        }

        IsUnlocking = true;
        UnlockError = null;
        try
        {
            await _api.LoginAsync(_session.BaseUrl, email, UnlockPassword);
            UnlockPassword = "";
            IsLocked = false;
            _idle.Reset(DateTimeOffset.Now);
            StartNotificationTimer();
            if (CurrentPage is IAutoRefreshPage)
                StartAutoRefresh(CurrentPage);
            ShowToast("Сессия разблокирована", false);
        }
        catch (ApiException ex)
        {
            UnlockError = ex.StatusCode switch
            {
                401 => "Неверный пароль",
                >= 500 => "Сервер временно недоступен. Попробуйте позже",
                0 => "Ошибка соединения с сервером. Проверьте доступность сети",
                _ => ex.UserMessage
            };
        }
        finally
        {
            IsUnlocking = false;
        }
    }

    [RelayCommand]
    private void CancelUnlock()
    {
        IsLocked = false;
        UnlockPassword = "";
        _session.Clear();
        _tokens?.Clear();
        StopTimers();
        LogoutRequested?.Invoke();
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
        catch (Exception ex)
        {
            DesktopLog.Warn("Не удалось выполнить выход на сервере", ex);
        }
        finally
        {
            IsBusy = false;
            _session.Clear();
            _tokens?.Clear();
            StopTimers();
            LogoutRequested?.Invoke();
        }
    }

    public void Dispose()
    {
        _navigation.NavigateRequested -= OnNavigationRequested;
        _session.SessionExpired -= OnSessionExpired;
        _toast.Shown -= OnToastShown;
        _navigationCts?.Cancel();
        _navigationCts?.Dispose();
        DetachPage();
        StopTimers();
    }

    private void Open(string route) => _navigation.Navigate(route);

    private void OnNavigationRequested(string route, string? id, string? tab) => _ = NavigateAsync(route, id, tab);

    private void OnSessionExpired()
    {
        Dispatcher.UIThread.Post(() =>
        {
            if (!_session.IsAuthenticated)
            {
                StopTimers();
                LogoutRequested?.Invoke();
            }
        });
    }

    private void AttachPage(PageViewModel page)
    {
        page.PropertyChanged += OnPagePropertyChanged;
    }

    private void DetachPage()
    {
        if (CurrentPage is not null)
            CurrentPage.PropertyChanged -= OnPagePropertyChanged;
        _autoRefreshTimer?.Stop();
        _autoRefreshTimer = null;
    }

    private void OnPagePropertyChanged(object? sender, PropertyChangedEventArgs e)
    {
        if (sender is not PageViewModel page)
            return;
        if (e.PropertyName == nameof(ViewModelBase.StatusMessage) && !string.IsNullOrWhiteSpace(page.StatusMessage))
            ShowToast(page.StatusMessage, false);
        if (e.PropertyName == nameof(ViewModelBase.ErrorMessage) && !string.IsNullOrWhiteSpace(page.ErrorMessage))
            ShowToast(page.ErrorMessage, true);
    }

    private void OnToastShown(string message, ToastKind kind) => ShowToast(message, kind == ToastKind.Error);

    private void EnsureToastTimer()
    {
        if (_toastTimer is not null)
            return;
        try
        {
            _toastTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2.8) };
            _toastTimer.Tick += (_, _) =>
            {
                _toastTimer?.Stop();
                IsToastVisible = false;
            };
        }
        catch (Exception ex)
        {
            DesktopLog.Warn("Не удалось создать таймер toast", ex);
        }
    }

    private void StartNotificationTimer()
    {
        if (_notificationTimer is not null)
        {
            _notificationTimer.Start();
            return;
        }
        try
        {
            _notificationTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(60) };
            _notificationTimer.Tick += async (_, _) => await LoadUnreadAsync();
            _notificationTimer.Start();
        }
        catch (Exception ex)
        {
            DesktopLog.Warn("Не удалось создать таймер уведомлений", ex);
        }
    }

    private async Task LoadUnreadAsync()
    {
        try
        {
            var items = await _api.GetNotificationsAsync(unread: true);
            UnreadNotifications = items.Count;
        }
        catch (Exception ex)
        {
            DesktopLog.Warn("Не удалось загрузить счётчик уведомлений", ex);
        }
    }

    private void StartAutoRefresh(PageViewModel page)
    {
        _autoRefreshTimer?.Stop();
        _autoRefreshTimer = null;
        if (page is not IAutoRefreshPage auto)
            return;
        try
        {
            _autoRefreshTimer = new DispatcherTimer { Interval = auto.RefreshInterval };
            _autoRefreshTimer.Tick += async (_, _) =>
            {
                try
                {
                    await auto.AutoRefreshAsync();
                }
                catch (Exception ex)
                {
                    DesktopLog.Warn("Ошибка автообновления страницы", ex);
                }
            };
            _autoRefreshTimer.Start();
        }
        catch (Exception ex)
        {
            DesktopLog.Warn("Не удалось создать таймер автообновления", ex);
        }
    }

    private void StartReconnectTimer()
    {
        if (_reconnectTimer is not null)
        {
            _reconnectTimer.Start();
            return;
        }
        try
        {
            _reconnectTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(10) };
            _reconnectTimer.Tick += async (_, _) => await TryReconnectAsync();
            _reconnectTimer.Start();
        }
        catch (Exception ex)
        {
            DesktopLog.Warn("Не удалось создать таймер переподключения", ex);
        }
    }

    private async Task TryReconnectAsync()
    {
        if (IsBusy || CurrentPage is not { } page)
            return;
        try
        {
            await page.LoadAsync();
            IsOnline = true;
            CanRetry = false;
            ErrorMessage = null;
            page.ErrorMessage = null;
            StopReconnectTimer();
            ShowToast("Связь с сервером восстановлена", false);
            if (page is IAutoRefreshPage)
                StartAutoRefresh(page);
        }
        catch (ApiException ex) when (ex.IsNetworkError)
        {
            IsOnline = false;
        }
        catch (OperationCanceledException)
        {
            // Повторная попытка отменена сменой раздела.
        }
        catch (Exception ex)
        {
            DesktopLog.Warn("Ошибка автоматического переподключения", ex);
        }
    }

    private void StopReconnectTimer() => _reconnectTimer?.Stop();

    private void StopTimers()
    {
        _toastTimer?.Stop();
        _notificationTimer?.Stop();
        _autoRefreshTimer?.Stop();
        _reconnectTimer?.Stop();
    }

    private void BuildBreadcrumbs(string route, string title)
    {
        Breadcrumbs.Clear();
        Breadcrumbs.Add(new("Главная", route == "dashboard" ? null : "dashboard", false));
        switch (route)
        {
            case "dashboard":
                Breadcrumbs.Add(new("Дашборд", null, true));
                break;
            case "work-orders":
                Breadcrumbs.Add(new("Заявки", null, true));
                break;
            case "work-order-create":
                Breadcrumbs.Add(new("Заявки", "work-orders", false));
                Breadcrumbs.Add(new("Новая заявка", null, true));
                break;
            case "work-order":
                Breadcrumbs.Add(new("Заявки", "work-orders", false));
                Breadcrumbs.Add(new("Карточка заявки", null, true));
                break;
            case "equipment":
                Breadcrumbs.Add(new("Оборудование", null, true));
                break;
            case "equipment-detail":
                Breadcrumbs.Add(new("Оборудование", "equipment", false));
                Breadcrumbs.Add(new("Карточка оборудования", null, true));
                break;
            case "schedule":
                Breadcrumbs.Add(new("График ТО", null, true));
                break;
            case "reports":
                Breadcrumbs.Add(new("Отчёты", null, true));
                break;
            case "materials":
                Breadcrumbs.Add(new("Материалы", null, true));
                break;
            case "brigades":
                Breadcrumbs.Add(new("Бригады", null, true));
                break;
            case "users":
                Breadcrumbs.Add(new("Пользователи", null, true));
                break;
            case "workshops":
                Breadcrumbs.Add(new("Цеха", null, true));
                break;
            case "notifications":
                Breadcrumbs.Add(new("Уведомления", null, true));
                break;
            case "audit":
                Breadcrumbs.Add(new("Аудит", null, true));
                break;
            case "settings":
                Breadcrumbs.Add(new("Настройки", null, true));
                break;
            default:
                Breadcrumbs.Add(new(title, null, true));
                break;
        }
        OnPropertyChanged(nameof(BreadcrumbText));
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
                (route == "work-order-create" && item.Route == "work-orders") ||
                (route == "equipment-detail" && item.Route == "equipment");
    }
}
