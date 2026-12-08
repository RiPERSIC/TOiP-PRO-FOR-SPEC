using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class EquipmentViewModelTests
{
    private static (EquipmentViewModel Vm, FakeApiClient Api, FakeDialogService Dialogs, NavigationService Navigation) Create(
        string role = "admin")
    {
        var api = new FakeApiClient();
        var dialogs = new FakeDialogService();
        var navigation = new NavigationService();
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User(role)));
        return (new EquipmentViewModel(api, navigation, dialogs, session), api, dialogs, navigation);
    }

    private static List<Equipment> SortableEquipment() =>
    [
        TestData.Equipment() with
        {
            Id = "EQ-003",
            InventoryNumber = "INV-003",
            Name = "Якорь",
            Model = "16К20",
            WorkshopId = "WS-1"
        },
        TestData.Equipment() with
        {
            Id = "EQ-001",
            InventoryNumber = "INV-001",
            Name = "Болт",
            Model = "16К20",
            WorkshopId = "WS-1"
        },
        TestData.Equipment() with
        {
            Id = "EQ-002",
            InventoryNumber = "INV-002",
            Name = "Винт",
            Model = "6Р82",
            WorkshopId = "WS-1"
        }
    ];

    [Fact]
    public async Task Load_applies_model_filter_and_local_sort()
    {
        var (vm, api, _, _) = Create();
        api.EquipmentItems = SortableEquipment();
        vm.ModelFilter = "16К20";
        vm.SortBy = "inventoryNumber";
        vm.SortDir = "asc";
        vm.PageSize = 50;

        await vm.LoadAsync();

        Assert.Equal(["INV-001", "INV-003"], vm.Items.Select(x => x.InventoryNumber));
        Assert.Equal(2, vm.Items.Count);
        Assert.False(vm.IsEmpty);
        Assert.NotNull(api.LastEquipmentQuery);
        Assert.Equal("16К20", api.LastEquipmentQuery!.Model);
        Assert.Equal("inventoryNumber", api.LastEquipmentQuery.SortBy);
        Assert.Equal("asc", api.LastEquipmentQuery.SortDir);
        Assert.Equal(50, api.LastEquipmentQuery.PageSize);
    }

    [Fact]
    public async Task Sort_command_toggles_direction_and_sends_server_sort()
    {
        var (vm, api, _, _) = Create();
        api.EquipmentItems = SortableEquipment();
        await vm.LoadAsync();

        await vm.SortCommand.ExecuteAsync("name");
        Assert.Equal("name", vm.SortBy);
        Assert.Equal("asc", vm.SortDir);
        Assert.Equal("name", api.LastEquipmentQuery!.SortBy);
        Assert.Equal("asc", api.LastEquipmentQuery.SortDir);
        Assert.Equal("Болт", vm.Items[0].Name);

        await vm.SortCommand.ExecuteAsync("name");
        Assert.Equal("desc", vm.SortDir);
        Assert.Equal("desc", api.LastEquipmentQuery!.SortDir);
        Assert.Equal("Якорь", vm.Items[0].Name);

        await vm.SortCommand.ExecuteAsync("commissioningDate");
        Assert.Equal("commissioningDate", vm.SortBy);
        Assert.Equal("desc", vm.SortDir);
    }

    [Fact]
    public async Task Reset_filters_restores_defaults_and_reloads()
    {
        var (vm, api, _, _) = Create();
        vm.Search = "станок";
        vm.ModelFilter = "16К20";
        vm.SelectedStatus = vm.StatusFilters.First(x => x.Value == "repair");
        vm.SortBy = "name";
        vm.SortDir = "desc";
        vm.Page = 3;

        await vm.ResetFiltersCommand.ExecuteAsync(null);

        Assert.Equal("", vm.Search);
        Assert.Equal("", vm.ModelFilter);
        Assert.Null(vm.SelectedStatus?.Value);
        Assert.Equal("inventoryNumber", vm.SortBy);
        Assert.Equal("asc", vm.SortDir);
        Assert.Equal(1, vm.Page);
        Assert.Null(api.LastEquipmentQuery!.Search);
        Assert.Null(api.LastEquipmentQuery.Model);
        Assert.Null(api.LastEquipmentQuery.Status);
        Assert.Equal("inventoryNumber", api.LastEquipmentQuery.SortBy);
    }

    [Fact]
    public async Task Delete_success_reloads_list_after_busy_reset()
    {
        var (vm, api, dialogs, _) = Create();
        await vm.LoadAsync();
        var loadsBefore = api.Calls.Count(x => x == "GetEquipmentAsync");

        await vm.DeleteEquipmentCommand.ExecuteAsync(api.EquipmentItems[0]);

        Assert.Contains("DeleteEquipmentAsync", api.Calls);
        Assert.Equal(loadsBefore + 1, api.Calls.Count(x => x == "GetEquipmentAsync"));
        Assert.Equal("Оборудование удалено", vm.StatusMessage);
        Assert.False(vm.IsBusy);
    }

    [Fact]
    public async Task Delete_conflict_shows_related_documents_hint()
    {
        var (vm, api, dialogs, _) = Create();
        await vm.LoadAsync();
        api.Errors["DeleteEquipmentAsync"] = new ApiException(409, "Конфликт", "CONFLICT");

        await vm.DeleteEquipmentCommand.ExecuteAsync(api.EquipmentItems[0]);

        Assert.Contains("Невозможно удалить оборудование", vm.ErrorMessage);
        Assert.Contains("заявки", vm.ErrorMessage);
        Assert.Equal(1, dialogs.ConfirmCount);
        Assert.False(vm.IsBusy);
    }

    [Fact]
    public void Open_history_navigates_to_history_tab()
    {
        var (vm, _, _, navigation) = Create();
        string? route = null;
        string? id = null;
        string? tab = null;
        navigation.NavigateRequested += (r, i, t) =>
        {
            route = r;
            id = i;
            tab = t;
        };

        vm.OpenHistoryCommand.Execute(TestData.Equipment());

        Assert.Equal("equipment-detail", route);
        Assert.Equal("EQ-001", id);
        Assert.Equal("history", tab);
    }

    [Theory]
    [InlineData("admin", true)]
    [InlineData("engineer", true)]
    [InlineData("master", false)]
    [InlineData("brigade_member", false)]
    public void Manage_permission_follows_role(string role, bool expected)
    {
        var (vm, _, _, _) = Create(role);

        Assert.Equal(expected, vm.CanManage);
    }
}
