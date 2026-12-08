using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Threading;
using Avalonia.VisualTree;
using Microsoft.Extensions.DependencyInjection;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Toir.Prof.Desktop.Views;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class HeadlessSmokeTests
{
    private static readonly Dictionary<string, (Type ViewModel, Type View)> RouteViews = new()
    {
        ["work-orders"] = (typeof(WorkOrdersViewModel), typeof(WorkOrdersView)),
        ["work-order-create"] = (typeof(WorkOrdersViewModel), typeof(WorkOrdersView)),
        ["equipment"] = (typeof(EquipmentViewModel), typeof(EquipmentView)),
        ["schedule"] = (typeof(ScheduleViewModel), typeof(ScheduleView)),
        ["materials"] = (typeof(MaterialsViewModel), typeof(MaterialsView)),
        ["brigades"] = (typeof(BrigadesViewModel), typeof(BrigadesView)),
        ["users"] = (typeof(UsersViewModel), typeof(UsersView)),
        ["workshops"] = (typeof(WorkshopsViewModel), typeof(WorkshopsView)),
        ["reports"] = (typeof(ReportsViewModel), typeof(ReportsView)),
        ["notifications"] = (typeof(NotificationsViewModel), typeof(NotificationsView)),
        ["audit"] = (typeof(AuditViewModel), typeof(AuditView)),
        ["settings"] = (typeof(SettingsViewModel), typeof(SettingsView))
    };

    private static readonly Dictionary<Type, Type> PageViews = new()
    {
        [typeof(DashboardViewModel)] = typeof(DashboardView),
        [typeof(WorkOrdersViewModel)] = typeof(WorkOrdersView),
        [typeof(WorkOrderDetailViewModel)] = typeof(WorkOrderDetailView),
        [typeof(EquipmentViewModel)] = typeof(EquipmentView),
        [typeof(EquipmentDetailViewModel)] = typeof(EquipmentDetailView),
        [typeof(ScheduleViewModel)] = typeof(ScheduleView),
        [typeof(MaterialsViewModel)] = typeof(MaterialsView),
        [typeof(BrigadesViewModel)] = typeof(BrigadesView),
        [typeof(UsersViewModel)] = typeof(UsersView),
        [typeof(WorkshopsViewModel)] = typeof(WorkshopsView),
        [typeof(ReportsViewModel)] = typeof(ReportsView),
        [typeof(NotificationsViewModel)] = typeof(NotificationsView),
        [typeof(AuditViewModel)] = typeof(AuditView),
        [typeof(SettingsViewModel)] = typeof(SettingsView)
    };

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
        var locator = new ViewLocator();

        window.Show();
        await shell.InitializeAsync();
        Dispatcher.UIThread.RunJobs();

        Assert.Equal("Дашборд", shell.PageTitle);
        Assert.Null(shell.ErrorMessage);
        Assert.IsType<DashboardViewModel>(shell.CurrentPage);
        Assert.IsType<DashboardView>(locator.Build(shell.CurrentPage!));

        foreach (var (route, expected) in RouteViews)
        {
            await shell.NavigateAsync(route);
            Dispatcher.UIThread.RunJobs();
            Assert.Null(shell.ErrorMessage);
            Assert.NotNull(shell.CurrentPage);
            Assert.IsType(expected.ViewModel, shell.CurrentPage);
            Assert.IsType(expected.View, locator.Build(shell.CurrentPage!));
        }

        await shell.NavigateAsync("work-order", "WO-1");
        Dispatcher.UIThread.RunJobs();
        Assert.IsType<WorkOrderDetailViewModel>(shell.CurrentPage);
        Assert.IsType<WorkOrderDetailView>(locator.Build(shell.CurrentPage!));
        Assert.Null(shell.ErrorMessage);

        await shell.NavigateAsync("equipment-detail", "EQ-001");
        Dispatcher.UIThread.RunJobs();
        Assert.IsType<EquipmentDetailViewModel>(shell.CurrentPage);
        Assert.IsType<EquipmentDetailView>(locator.Build(shell.CurrentPage!));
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
            provider.GetRequiredService<WorkOrderDetailViewModel>(),
            provider.GetRequiredService<EquipmentViewModel>(),
            provider.GetRequiredService<EquipmentDetailViewModel>(),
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
            Assert.True(PageViews.TryGetValue(page.GetType(), out var expected),
                $"Для {page.GetType().Name} не задан ожидаемый View");
            Assert.IsType(expected, control);
        }
    }

    [AvaloniaFact]
    public async Task New_screens_load_data_and_render()
    {
        var api = new FakeApiClient();
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User("admin")));
        var navigation = new NavigationService();
        var provider = BuildProvider(api, session, navigation);

        var dashboard = provider.GetRequiredService<DashboardViewModel>();
        await dashboard.LoadAsync();
        Assert.NotEmpty(dashboard.Kpis);
        Assert.True(dashboard.HasActiveOrders);
        Assert.NotEmpty(dashboard.ActiveOrders);
        Assert.True(dashboard.HasUpcoming);
        Assert.NotEmpty(dashboard.Upcoming);
        RenderAndClose(dashboard, typeof(DashboardView));

        var equipment = provider.GetRequiredService<EquipmentViewModel>();
        await equipment.LoadAsync();
        Assert.NotEmpty(equipment.Items);
        Assert.False(equipment.IsEmpty);
        RenderAndClose(equipment, typeof(EquipmentView));

        var schedule = provider.GetRequiredService<ScheduleViewModel>();
        await schedule.LoadAsync();
        Assert.NotEmpty(schedule.Items);
        Assert.Equal(42, schedule.CalendarDays.Count);
        Assert.Contains(schedule.CalendarDays, day => day.IsToday);
        RenderAndClose(schedule, typeof(ScheduleView));

        var reports = provider.GetRequiredService<ReportsViewModel>();
        await reports.LoadAsync();
        await reports.PreviewCommand.ExecuteAsync(null);
        Assert.True(reports.HasPreview);
        Assert.False(reports.PreviewUnavailable);
        Assert.Equal(2, reports.PreviewHeaders.Count);
        Assert.NotEmpty(reports.PreviewDisplayRows);
        RenderAndClose(reports, typeof(ReportsView));
    }

    private static void RenderAndClose(PageViewModel page, Type expectedView)
    {
        var view = new ViewLocator().Build(page);
        Assert.NotNull(view);
        Assert.IsType(expectedView, view);
        view!.DataContext = page;

        var window = new Window { Content = view, Width = 1280, Height = 800 };
        window.Show();
        Dispatcher.UIThread.RunJobs();

        Assert.True(window.IsVisible);
        Assert.NotNull(view.GetVisualRoot());
        window.Close();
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
