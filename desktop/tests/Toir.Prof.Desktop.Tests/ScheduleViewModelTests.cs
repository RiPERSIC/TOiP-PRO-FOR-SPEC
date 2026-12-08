using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class ScheduleViewModelTests
{
    private static (ScheduleViewModel Vm, FakeApiClient Api, FakeDialogService Dialogs) Create()
    {
        var api = new FakeApiClient();
        var dialogs = new FakeDialogService();
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User()));
        return (new ScheduleViewModel(api, new NavigationService(), dialogs, session), api, dialogs);
    }

    [Fact]
    public void Calendar_builds_month_grid_and_switches_to_week()
    {
        var (vm, _, _) = Create();

        Assert.Equal(42, vm.CalendarDays.Count);
        Assert.Contains(vm.CalendarDays, day => day.IsToday);
        Assert.NotEmpty(vm.CalendarTitle);

        vm.ToggleCalendarViewCommand.Execute(null);
        Assert.True(vm.IsWeekView);
        Assert.Equal(7, vm.CalendarDays.Count);
        Assert.Equal("Месяц", vm.CalendarToggleLabel);

        vm.ToggleCalendarViewCommand.Execute(null);
        Assert.False(vm.IsWeekView);
        Assert.Equal(42, vm.CalendarDays.Count);
        Assert.Equal("Неделя", vm.CalendarToggleLabel);
    }

    [Fact]
    public void Calendar_month_navigation_changes_title()
    {
        var (vm, _, _) = Create();
        var initial = vm.CalendarTitle;

        vm.NextCalendarCommand.Execute(null);

        Assert.NotEqual(initial, vm.CalendarTitle);
        Assert.Equal(42, vm.CalendarDays.Count);

        vm.PreviousCalendarCommand.Execute(null);
        Assert.Equal(initial, vm.CalendarTitle);
    }

    [Fact]
    public async Task Open_calendar_day_filters_period_and_resets_page()
    {
        var (vm, api, _) = Create();
        await vm.LoadAsync();
        var day = vm.CalendarDays.First(x => x.Date > DateOnly.FromDateTime(DateTime.Today));
        vm.Page = 2;

        await vm.OpenCalendarDayCommand.ExecuteAsync(day);

        Assert.Equal(day.Date, vm.SelectedCalendarDate);
        Assert.Equal(day.Date, DateOnly.FromDateTime(vm.FromDate!.Value.LocalDateTime));
        Assert.Equal(day.Date, DateOnly.FromDateTime(vm.ToDate!.Value.LocalDateTime));
        Assert.Equal(1, vm.Page);
        var query = api.ScheduleQueries.Last(x => x.PageSize == 25);
        Assert.Equal(day.Date, query.From);
        Assert.Equal(day.Date, query.To);
        Assert.Equal(1, query.Page);
    }

    [Fact]
    public async Task Maintenance_type_filter_is_passed_to_api()
    {
        var (vm, api, _) = Create();
        await vm.LoadAsync();
        Assert.True(vm.MaintenanceTypeFilters.Count > 1);

        vm.SelectedMaintenanceType = vm.MaintenanceTypeFilters.Single(x => x.Value == "TO-1");
        await vm.SearchCommand.ExecuteAsync(null);

        Assert.NotNull(api.LastScheduleQuery);
        Assert.Equal("TO-1", api.LastScheduleQuery!.MaintenanceTypeId);
    }

    [Fact]
    public async Task Sort_command_requests_server_sort_and_toggles_direction()
    {
        var (vm, api, _) = Create();
        await vm.LoadAsync();

        await vm.SortCommand.ExecuteAsync("equipmentName");
        Assert.Equal("equipmentName:asc", vm.SelectedSort?.Value);
        Assert.Equal("equipmentName", api.LastScheduleQuery!.SortBy);
        Assert.Equal("asc", api.LastScheduleQuery.SortDir);

        await vm.SortCommand.ExecuteAsync("plannedDate");
        Assert.Equal("plannedDate:asc", vm.SelectedSort?.Value);
        await vm.SortCommand.ExecuteAsync("plannedDate");
        Assert.Equal("plannedDate:desc", vm.SelectedSort?.Value);
        Assert.Equal("desc", api.LastScheduleQuery!.SortDir);
    }

    [Fact]
    public async Task Upcoming_mode_filters_and_sorts_locally()
    {
        var (vm, api, _) = Create();
        api.ScheduleItems =
        [
            TestData.Schedule() with
            {
                Id = "SCH-1",
                EquipmentName = "Болт",
                MaintenanceTypeId = "TO-1",
                PlannedDate = DateOnly.FromDateTime(DateTime.Today.AddDays(2))
            },
            TestData.Schedule() with
            {
                Id = "SCH-2",
                EquipmentName = "Якорь",
                MaintenanceTypeId = "TO-2",
                PlannedDate = DateOnly.FromDateTime(DateTime.Today.AddDays(1))
            }
        ];
        vm.SelectedMode = vm.ModeFilters.Single(x => x.Value == "upcoming");
        vm.SelectedSort = vm.SortFilters.Single(x => x.Value == "equipmentName:asc");

        await vm.SearchCommand.ExecuteAsync(null);

        Assert.Equal(["Болт", "Якорь"], vm.Items.Select(x => x.EquipmentName));
        Assert.Equal(2, vm.Total);
        Assert.Equal(1, vm.TotalPages);
        Assert.Contains("GetScheduleUpcomingAsync", api.Calls);
    }

    [Fact]
    public async Task Page_size_is_passed_to_api()
    {
        var (vm, api, _) = Create();
        vm.PageSize = 50;

        await vm.SearchCommand.ExecuteAsync(null);

        Assert.Equal(50, api.ScheduleQueries.First(x => x.PageSize == 50).PageSize);
    }

    [Fact]
    public async Task Delete_conflict_explains_created_request()
    {
        var (vm, api, _) = Create();
        await vm.LoadAsync();
        api.Errors["DeleteScheduleAsync"] = new ApiException(409, "Конфликт", "CONFLICT");

        await vm.CancelEntryCommand.ExecuteAsync(TestData.Schedule());

        Assert.Equal("Запись нельзя удалить, так как по ней уже создана заявка", vm.ErrorMessage);
        Assert.False(vm.IsBusy);
    }

    [Fact]
    public async Task Auto_refresh_failure_is_silent_and_keeps_rows()
    {
        var (vm, api, _) = Create();
        await vm.LoadAsync();
        api.Errors["GetScheduleAsync"] = ApiException.Network();

        await vm.AutoRefreshAsync();

        Assert.Null(vm.ErrorMessage);
        Assert.Single(vm.Items);
    }

    [Fact]
    public void Refresh_interval_is_60_seconds()
    {
        var (vm, _, _) = Create();

        Assert.Equal(TimeSpan.FromSeconds(60), vm.RefreshInterval);
    }
}
