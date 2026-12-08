using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Threading;
using Microsoft.Extensions.DependencyInjection;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Toir.Prof.Desktop.Views;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class HeadlessSmokeTests
{
    [AvaloniaFact]
    public void Login_window_renders()
    {
        var directory = Path.Combine(Path.GetTempPath(), "toir-headless-" + Guid.NewGuid().ToString("N"));
        var viewModel = new LoginViewModel(new FakeApiClient(), new AppSettings(Path.Combine(directory, "settings.json")));
        var window = new LoginWindow { DataContext = viewModel };

        window.Show();
        Dispatcher.UIThread.RunJobs();

        Assert.NotNull(window.Content);
        Assert.True(window.IsVisible);
        window.Close();
    }

    [AvaloniaFact]
    public async Task Main_window_renders_and_navigates_all_routes()
    {
        var api = new FakeApiClient();
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User("admin")));
        var navigation = new NavigationService();
        var provider = BuildProvider(api, session, navigation);
        var shell = new ShellViewModel(provider, api, session, navigation);
        var window = new MainWindow { DataContext = shell };

        window.Show();
        await shell.InitializeAsync();
        Dispatcher.UIThread.RunJobs();

        Assert.Equal("Дашборд", shell.PageTitle);
        Assert.Null(shell.ErrorMessage);
        Assert.IsType<DashboardViewModel>(shell.CurrentPage);

        var routes = new[]
        {
            "work-orders", "equipment", "schedule", "materials", "brigades",
            "users", "workshops", "reports", "notifications", "audit", "settings"
        };
        foreach (var route in routes)
        {
            await shell.NavigateAsync(route);
            Dispatcher.UIThread.RunJobs();
            Assert.Null(shell.ErrorMessage);
            Assert.NotNull(shell.CurrentPage);
        }

        await shell.NavigateAsync("work-order", "WO-1");
        Dispatcher.UIThread.RunJobs();
        Assert.IsType<WorkOrderDetailViewModel>(shell.CurrentPage);
        Assert.Null(shell.ErrorMessage);

        await shell.NavigateAsync("equipment-detail", "EQ-001");
        Dispatcher.UIThread.RunJobs();
        Assert.IsType<EquipmentDetailViewModel>(shell.CurrentPage);
        Assert.Null(shell.ErrorMessage);

        window.Close();
    }

    [AvaloniaFact]
    public void View_locator_resolves_every_page()
    {
        var api = new FakeApiClient();
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User("admin")));
        var navigation = new NavigationService();
        var provider = BuildProvider(api, session, navigation);
        var locator = new ViewLocator();

        var pages = new PageViewModel[]
        {
            provider.GetRequiredService<DashboardViewModel>(),
            provider.GetRequiredService<WorkOrdersViewModel>(),
            provider.GetRequiredService<EquipmentViewModel>(),
            provider.GetRequiredService<ScheduleViewModel>(),
            provider.GetRequiredService<MaterialsViewModel>(),
            provider.GetRequiredService<BrigadesViewModel>(),
            provider.GetRequiredService<UsersViewModel>(),
            provider.GetRequiredService<WorkshopsViewModel>(),
            provider.GetRequiredService<ReportsViewModel>(),
            provider.GetRequiredService<NotificationsViewModel>(),
            provider.GetRequiredService<AuditViewModel>(),
            provider.GetRequiredService<SettingsViewModel>()
        };

        foreach (var page in pages)
        {
            var control = locator.Build(page);
            Assert.NotNull(control);
            Assert.IsNotType<TextBlock>(control);
        }
    }

    private static IServiceProvider BuildProvider(IApiClient api, SessionService session, INavigationService navigation)
    {
        var services = new ServiceCollection();
        services.AddSingleton(api);
        services.AddSingleton(session);
        services.AddSingleton(navigation);
        services.AddSingleton<IDialogService>(new FakeDialogService());
        services.AddSingleton<IFilePickerService>(new FakeFilePickerService());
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
}
