using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class WorkOrdersViewModelTests
{
    private static (WorkOrdersViewModel Vm, FakeApiClient Api, SessionService Session) Create(string role = "admin")
    {
        var api = new FakeApiClient();
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User(role)));
        var vm = new WorkOrdersViewModel(api, new NavigationService(), new FakeDialogService(), session);
        return (vm, api, session);
    }

    [Fact]
    public async Task Load_fills_rows_and_totals()
    {
        var (vm, api, _) = Create();

        await vm.LoadAsync();

        Assert.Single(vm.Orders);
        Assert.Equal(1, vm.Total);
        Assert.Equal("1 / 1", vm.PageLabel);
        Assert.False(vm.IsEmpty);
        Assert.Equal(1, api.LastWorkOrderQuery!.Page);
        Assert.Equal(25, api.LastWorkOrderQuery.PageSize);
        Assert.False(vm.HasNext);
        Assert.False(vm.HasPrevious);
    }

    [Fact]
    public async Task Filters_are_passed_to_api_and_reset_page()
    {
        var (vm, api, _) = Create();
        vm.Page = 3;
        vm.Search = "  подшипник  ";
        vm.SelectedStatus = vm.StatusFilters.First(x => x.Value == "in_progress");
        vm.SelectedPriority = vm.PriorityFilters.First(x => x.Value == "high");
        vm.SelectedType = vm.TypeFilters.First(x => x.Value == "emergency");
        vm.OverdueOnly = true;

        await vm.SearchCommand.ExecuteAsync(null);

        var query = api.LastWorkOrderQuery!;
        Assert.Equal(1, query.Page);
        Assert.Equal("подшипник", query.Search);
        Assert.Equal("in_progress", query.Status);
        Assert.Equal("high", query.Priority);
        Assert.Equal("emergency", query.Type);
        Assert.True(query.Overdue);
    }

    [Fact]
    public async Task Next_and_previous_page_change_query()
    {
        var (vm, api, _) = Create();
        api.Orders = Enumerable.Range(1, 30)
            .Select(i => TestData.Order() with { Id = $"WO-{i}", Number = $"Z-{i:000}" })
            .ToList();
        vm.PageSize = 25;
        await vm.LoadAsync();
        Assert.True(vm.HasNext);

        await vm.NextPageCommand.ExecuteAsync(null);
        Assert.Equal(2, api.LastWorkOrderQuery!.Page);
        Assert.True(vm.HasPrevious);

        await vm.PreviousPageCommand.ExecuteAsync(null);
        Assert.Equal(1, api.LastWorkOrderQuery.Page);
    }

    [Fact]
    public async Task Api_error_sets_error_message_and_empty_state()
    {
        var (vm, api, _) = Create();
        api.Errors["GetWorkOrdersAsync"] = new ApiException(500, "Внутренняя ошибка", "INTERNAL");

        await vm.LoadAsync();

        Assert.Equal("Внутренняя ошибка", vm.ErrorMessage);
        Assert.True(vm.HasError);
        Assert.True(vm.IsEmpty);
    }

    [Theory]
    [InlineData("admin", true)]
    [InlineData("master", true)]
    [InlineData("engineer", true)]
    [InlineData("brigade_member", false)]
    [InlineData("manager", false)]
    public void Create_permission_depends_on_role(string role, bool expected)
    {
        var (vm, _, _) = Create(role);
        Assert.Equal(expected, vm.CanCreate);
    }
}
