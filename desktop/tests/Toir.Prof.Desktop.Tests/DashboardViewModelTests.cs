using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class DashboardViewModelTests
{
    private static (DashboardViewModel Vm, FakeApiClient Api, NavigationService Navigation) Create()
    {
        var api = new FakeApiClient();
        var navigation = new NavigationService();
        return (new DashboardViewModel(api, navigation), api, navigation);
    }

    [Fact]
    public async Task Load_fills_kpis_active_orders_and_upcoming_maintenance()
    {
        var (vm, api, _) = Create();

        await vm.LoadAsync();

        Assert.Equal(8, vm.Kpis.Count);
        Assert.Equal("15", vm.Kpis[0].Value);
        Assert.Equal("5", vm.Kpis[1].Value);
        Assert.Equal("3", vm.Kpis[3].Value);
        Assert.True(vm.HasActiveOrders);
        Assert.Single(vm.ActiveOrders);
        Assert.Equal("WO-1", vm.ActiveOrders[0].Id);
        Assert.True(vm.HasUpcoming);
        Assert.Single(vm.Upcoming);
        Assert.True(vm.HasViolations);
        Assert.True(vm.HasDowntime);
        Assert.True(vm.HasRecentOrders);
        Assert.Contains("GetDashboardAsync", api.Calls);
        Assert.Contains("GetWorkOrdersAsync", api.Calls);
        Assert.Contains("GetScheduleUpcomingAsync", api.Calls);
        Assert.Equal(10, api.LastWorkOrderQuery!.PageSize);
        Assert.Equal("created,assigned,in_progress,awaiting_parts", api.LastWorkOrderQuery.Status);
        Assert.Null(vm.ErrorMessage);
    }

    [Fact]
    public async Task Active_orders_fall_back_to_dashboard_when_query_fails()
    {
        var (vm, api, _) = Create();
        api.Errors["GetWorkOrdersAsync"] = ApiException.Network();

        await vm.LoadAsync();

        Assert.True(vm.HasActiveOrders);
        Assert.Single(vm.ActiveOrders);
        Assert.Null(vm.ErrorMessage);
        Assert.False(vm.IsBusy);
    }

    [Fact]
    public async Task Upcoming_failure_keeps_block_empty_without_page_error()
    {
        var (vm, api, _) = Create();
        api.Errors["GetScheduleUpcomingAsync"] = new ApiException(500, "Внутренняя ошибка", "INTERNAL");

        await vm.LoadAsync();

        Assert.False(vm.HasUpcoming);
        Assert.Empty(vm.Upcoming);
        Assert.Null(vm.ErrorMessage);
        Assert.False(vm.IsBusy);
    }

    [Fact]
    public void Refresh_interval_is_60_seconds()
    {
        var (vm, _, _) = Create();

        Assert.Equal(TimeSpan.FromSeconds(60), vm.RefreshInterval);
    }

    [Fact]
    public void Open_upcoming_navigates_to_equipment_schedule_tab()
    {
        var (vm, _, navigation) = Create();
        string? route = null;
        string? id = null;
        string? tab = null;
        navigation.NavigateRequested += (r, i, t) =>
        {
            route = r;
            id = i;
            tab = t;
        };

        vm.OpenUpcomingCommand.Execute(TestData.Schedule());

        Assert.Equal("equipment-detail", route);
        Assert.Equal("EQ-001", id);
        Assert.Equal("schedule", tab);
    }
}
