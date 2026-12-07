using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class ReportsViewModelTests
{
    private static (ReportsViewModel Vm, FakeApiClient Api, FakeFilePickerService Files) Create()
    {
        var api = new FakeApiClient();
        var files = new FakeFilePickerService();
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User()));
        return (new ReportsViewModel(api, files, session), api, files);
    }

    [Fact]
    public async Task Load_fills_workshops_and_selects_first()
    {
        var (vm, api, _) = Create();

        await vm.LoadAsync();

        Assert.Single(vm.Workshops);
        Assert.NotNull(vm.SelectedWorkshop);
        Assert.Contains("GetWorkshopsAsync", api.Calls);
    }

    [Fact]
    public void Entity_and_workshop_requirements_follow_type()
    {
        var (vm, _, _) = Create();
        Assert.False(vm.NeedsEntity);
        Assert.False(vm.NeedsWorkshop);

        vm.SelectedType = vm.Types.First(x => x.Value == "equipment");
        Assert.True(vm.NeedsEntity);
        Assert.False(vm.NeedsWorkshop);

        vm.SelectedType = vm.Types.First(x => x.Value == "workshop");
        Assert.False(vm.NeedsEntity);
        Assert.True(vm.NeedsWorkshop);
    }

    [Fact]
    public async Task Missing_entity_id_is_rejected_before_export()
    {
        var (vm, api, _) = Create();
        vm.SelectedType = vm.Types.First(x => x.Value == "equipment");
        vm.EntityId = "  ";

        await vm.GenerateCommand.ExecuteAsync(null);

        Assert.Contains("ID", vm.ErrorMessage);
        Assert.Empty(api.Calls);
    }

    [Fact]
    public async Task Invalid_period_is_rejected()
    {
        var (vm, api, _) = Create();
        vm.FromDate = new DateTimeOffset(2026, 12, 10, 0, 0, 0, TimeSpan.Zero);
        vm.ToDate = new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);

        await vm.GenerateCommand.ExecuteAsync(null);

        Assert.Contains("позже", vm.ErrorMessage);
        Assert.Empty(api.Calls);
    }

    [Fact]
    public async Task Generate_creates_export_downloads_and_saves_file()
    {
        var (vm, api, files) = Create();
        await vm.LoadAsync();
        vm.SelectedType = vm.Types.First(x => x.Value == "equipment");
        vm.SelectedFormat = vm.Formats.First(x => x.Value == "xlsx");
        vm.EntityId = "EQ-001";
        vm.FromDate = new DateTimeOffset(2026, 11, 1, 0, 0, 0, TimeSpan.Zero);
        vm.ToDate = new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);

        await vm.GenerateCommand.ExecuteAsync(null);

        Assert.NotNull(api.LastExportRequest);
        Assert.Equal("equipment", api.LastExportRequest!.Type);
        Assert.Equal("xlsx", api.LastExportRequest.Format);
        Assert.Equal("EQ-001", api.LastExportRequest.EntityId);
        Assert.Equal(new DateOnly(2026, 11, 1), api.LastExportRequest.From);
        Assert.Equal(new DateOnly(2026, 12, 1), api.LastExportRequest.To);
        Assert.Contains("CreateExportAsync", api.Calls);
        Assert.Contains("DownloadExportAsync", api.Calls);
        Assert.Equal([4, 5, 6], files.LastContent);
        Assert.Equal("report.xlsx", files.LastName);
        Assert.Equal("report.xlsx", vm.LastFile);
        Assert.Equal("3 Б", vm.LastSize);
        Assert.True(vm.HasLastFile);
        Assert.Contains("сохранён", vm.StatusMessage);
    }

    [Fact]
    public async Task Cancelled_save_is_reported_but_file_name_kept()
    {
        var (vm, api, files) = Create();
        files.SaveResult = false;
        await vm.LoadAsync();

        await vm.GenerateCommand.ExecuteAsync(null);

        Assert.Equal("report.pdf", vm.LastFile);
        Assert.Contains("отменено", vm.StatusMessage);
        Assert.NotNull(api.LastExportRequest);
    }

    [Fact]
    public async Task Export_error_is_shown()
    {
        var (vm, api, _) = Create();
        api.Errors["CreateExportAsync"] = new ApiException(403, "Недостаточно прав", "FORBIDDEN");
        await vm.LoadAsync();

        await vm.GenerateCommand.ExecuteAsync(null);

        Assert.Equal("Недостаточно прав", vm.ErrorMessage);
        Assert.False(vm.IsBusy);
    }
}
