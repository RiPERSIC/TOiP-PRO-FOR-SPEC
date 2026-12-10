using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class WorkOrderDetailViewModelTests
{
    private static (WorkOrderDetailViewModel Vm, FakeApiClient Api, FakeDialogService Dialogs) Create(
        string role, string status)
    {
        var api = new FakeApiClient { Detail = TestData.Detail(status) };
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User(role)));
        var dialogs = new FakeDialogService();
        var vm = new WorkOrderDetailViewModel(api, dialogs, new NavigationService(), session)
        {
            Parameter = "WO-1"
        };
        return (vm, api, dialogs);
    }

    [Theory]
    [InlineData("admin", "created", true, false, false)]
    [InlineData("engineer", "assigned", true, false, false)]
    [InlineData("master", "assigned", true, true, false)]
    [InlineData("master", "completed", false, false, true)]
    [InlineData("brigade_member", "in_progress", false, false, false)]
    public async Task Actions_follow_role_and_status(string role, string status, bool assign, bool start, bool close)
    {
        var (vm, _, _) = Create(role, status);

        await vm.LoadAsync();

        Assert.Equal(assign, vm.CanAssign);
        Assert.Equal(start, vm.CanStart);
        Assert.Equal(close, vm.CanClose);
        Assert.Equal("Z-2026-000001", vm.Number);
        Assert.Equal("WO-1", vm.Detail!.WorkOrder.Id);
    }

    [Fact]
    public async Task Brigade_member_can_complete_and_add_material_in_progress()
    {
        var (vm, _, _) = Create("brigade_member", "in_progress");

        await vm.LoadAsync();

        Assert.True(vm.CanComplete);
        Assert.Equal("Ещё не принята", vm.AcceptedByLabel);
        Assert.True(vm.CanAddMaterial);
        Assert.True(vm.CanAwaitParts);
        Assert.False(vm.CanAssign);
        Assert.False(vm.CanClose);
    }

    [Fact]
    public async Task Complete_dialog_result_is_sent_to_api_and_card_reloads()
    {
        var (vm, api, dialogs) = Create("master", "in_progress");
        dialogs.CompleteResult = new CompleteInput("Работы выполнены", [new CompleteMaterialInput("M-001", 2)], null);
        await vm.LoadAsync();

        await vm.CompleteCommand.ExecuteAsync(null);

        Assert.NotNull(api.LastCompleteInput);
        Assert.Equal("Работы выполнены", api.LastCompleteInput!.Report);
        Assert.Single(api.LastCompleteInput.Materials!);
        Assert.Contains("CompleteWorkOrderAsync", api.Calls);
        Assert.Contains("GetWorkOrderDetailAsync", api.Calls);
        Assert.Equal("Работы завершены. Заявка ожидает приёмки", vm.StatusMessage);
    }

    [Fact]
    public async Task Complete_conflict_shows_refresh_hint()
    {
        var (vm, api, dialogs) = Create("master", "in_progress");
        dialogs.CompleteResult = new CompleteInput("Работы", [], null);
        api.Errors["CompleteWorkOrderAsync"] = new ApiException(409, "Данные устарели", "CONFLICT");
        await vm.LoadAsync();

        await vm.CompleteCommand.ExecuteAsync(null);

        Assert.Contains("Обновите карточку", vm.ErrorMessage);
    }

    [Fact]
    public async Task Load_reads_photos_and_materials()
    {
        var (vm, api, _) = Create("admin", "assigned");
        api.Photos.Add(new WorkOrderPhoto("P-1", "WO-1", "before", "defect.jpg", "image/jpeg", TestData.Now, "/api/v1/file"));

        await vm.LoadAsync();

        Assert.True(vm.HasPhotos);
        Assert.Single(vm.Photos);
        Assert.Single(vm.Materials);
        Assert.Single(vm.Timeline);
    }

    [Fact]
    public async Task Missing_parameter_sets_error_without_api_call()
    {
        var api = new FakeApiClient();
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User()));
        var vm = new WorkOrderDetailViewModel(api, new FakeDialogService(), new NavigationService(), session);

        await vm.LoadAsync();

        Assert.Equal("Не указана заявка", vm.ErrorMessage);
        Assert.Empty(api.Calls);
    }

    [Fact]
    public async Task Cancel_requires_reason_and_reloads()
    {
        var (vm, api, dialogs) = Create("admin", "assigned");
        dialogs.AutoSubmitForm = true;
        await vm.LoadAsync();

        await vm.CancelCommand.ExecuteAsync(null);

        Assert.Contains("CancelWorkOrderAsync", api.Calls);
        Assert.Equal("Заявка отменена", vm.StatusMessage);
    }
}
