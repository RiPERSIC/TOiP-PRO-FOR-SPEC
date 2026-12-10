using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml;
using Avalonia.Threading;
using Microsoft.Extensions.DependencyInjection;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Toir.Prof.Desktop.Views;

namespace Toir.Prof.Desktop;

public partial class App : Application
{
    private IServiceProvider? _services;
    private bool _switching;

    public override void Initialize() => AvaloniaXamlLoader.Load(this);

    public override void OnFrameworkInitializationCompleted()
    {
        AppDomain.CurrentDomain.UnhandledException += (_, e) =>
            DesktopLog.Error("Необработанное исключение", e.ExceptionObject as Exception);
        TaskScheduler.UnobservedTaskException += (_, e) =>
        {
            DesktopLog.Error("Необработанное исключение фоновой задачи", e.Exception);
            e.SetObserved();
        };
        Dispatcher.UIThread.UnhandledException += OnUiException;

        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
        {
            _services = ConfigureServices();
            desktop.ShutdownMode = ShutdownMode.OnLastWindowClose;
            desktop.MainWindow = CreateLoginWindow();
        }
        base.OnFrameworkInitializationCompleted();
    }

    private static IServiceProvider ConfigureServices()
    {
        var services = new ServiceCollection();
        services.AddSingleton(new AppSettings());
        services.AddSingleton<TokenStore>();
        services.AddSingleton<FormDraftStore>();
        services.AddSingleton<OperationQueue>();
        services.AddSingleton<ToastService>();
        services.AddSingleton(sp => new SessionService(sp.GetRequiredService<TokenStore>()));
        services.AddSingleton<INavigationService, NavigationService>();
        services.AddSingleton<IDialogService>(sp => new DialogService(sp.GetRequiredService<FormDraftStore>()));
        services.AddSingleton<IFilePickerService, FilePickerService>();
        services.AddHttpClient("toir", client => client.Timeout = TimeSpan.FromSeconds(30));
        services.AddSingleton<IApiClient>(sp => new ApiClient(
            sp.GetRequiredService<IHttpClientFactory>().CreateClient("toir"),
            sp.GetRequiredService<SessionService>()));

        services.AddTransient<LoginViewModel>();
        services.AddTransient<ShellViewModel>();
        services.AddTransient<DashboardViewModel>();
        services.AddTransient<WorkOrdersViewModel>();
        services.AddTransient<WorkOrderDetailViewModel>();
        services.AddTransient<EquipmentViewModel>();
        services.AddTransient<EquipmentDetailViewModel>();
        services.AddTransient<ScheduleViewModel>();
        services.AddTransient<MaterialsViewModel>();
        services.AddTransient<BrigadesViewModel>();
        services.AddTransient<UsersViewModel>();
        services.AddTransient<WorkshopsViewModel>();
        services.AddTransient<ReportsViewModel>();
        services.AddTransient<NotificationsViewModel>();
        services.AddTransient<AuditViewModel>();
        services.AddTransient<SettingsViewModel>();
        return services.BuildServiceProvider();
    }

    private LoginWindow CreateLoginWindow()
    {
        var services = _services ?? throw new InvalidOperationException("DI не инициализирован");
        var viewModel = services.GetRequiredService<LoginViewModel>();
        var window = new LoginWindow { DataContext = viewModel };
        viewModel.LoggedIn += () => OnLoggedIn(viewModel, window);
        window.Opened += OnLoginWindowOpened;
        return window;

        void OnLoginWindowOpened(object? sender, EventArgs e)
        {
            window.Opened -= OnLoginWindowOpened;
            _ = RestoreSessionAsync(viewModel);
        }
    }

    private async Task RestoreSessionAsync(LoginViewModel viewModel)
    {
        try
        {
            await viewModel.TryRestoreAsync();
        }
        catch (Exception ex)
        {
            DesktopLog.Error("Ошибка автозапуска сохранённой сессии", ex);
        }
    }

    private async void OnLoggedIn(LoginViewModel loginViewModel, LoginWindow loginWindow)
    {
        if (_switching || _services is null)
            return;
        _switching = true;
        try
        {
            var shell = _services.GetRequiredService<ShellViewModel>();
            var main = new MainWindow { DataContext = shell };
            shell.LogoutRequested += () => ShowLogin(shell, main);

            if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
            {
                desktop.MainWindow = main;
                main.Show();
                loginWindow.Close();
                loginViewModel.Password = "";
                // Инициализация делает сетевые запросы. Если они завершают сессию,
                // обработчик выхода должен иметь возможность показать экран входа.
                _switching = false;
                await shell.InitializeAsync();
            }
        }
        catch (Exception ex)
        {
            DesktopLog.Error("Не удалось открыть главное окно", ex);
            loginViewModel.ErrorMessage = "Не удалось открыть главное окно: " + ex.Message;
        }
        finally
        {
            _switching = false;
        }
    }

    private void ShowLogin(ShellViewModel shell, MainWindow main)
    {
        if (_switching || _services is null)
            return;
        _switching = true;
        try
        {
            shell.Dispose();
            var login = CreateLoginWindow();
            if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
            {
                desktop.MainWindow = login;
                login.Show();
                main.Close();
            }
        }
        finally
        {
            _switching = false;
        }
    }

    private void OnUiException(object? sender, DispatcherUnhandledExceptionEventArgs e)
    {
        DesktopLog.Error("Необработанное исключение UI", e.Exception);
        e.Handled = true;
        try
        {
            var dialogs = _services?.GetService<IDialogService>();
            if (dialogs is not null)
                _ = dialogs.ShowMessageAsync("Ошибка приложения",
                    "Произошла непредвиденная ошибка. Подробности записаны в журнал приложения.");
        }
        catch (Exception ex)
        {
            DesktopLog.Error("Не удалось показать сообщение об ошибке", ex);
        }
    }
}
