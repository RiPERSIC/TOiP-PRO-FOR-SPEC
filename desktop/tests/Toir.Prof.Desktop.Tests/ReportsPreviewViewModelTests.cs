using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

/// <summary>DR-03/DR-05: предпросмотр отчёта, сортировка, группировка, диаграмма и шаблоны.</summary>
public sealed class ReportsPreviewViewModelTests
{
    private static (ReportsViewModel Vm, FakeApiClient Api, FakeDialogService Dialogs, AppSettings Settings, string Directory) Create()
    {
        var api = new FakeApiClient();
        var files = new FakeFilePickerService();
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User()));
        var directory = Path.Combine(Path.GetTempPath(), "toir-reports-" + Guid.NewGuid().ToString("N"));
        var settings = new AppSettings(Path.Combine(directory, "settings.json"));
        settings.Load();
        var dialogs = new FakeDialogService { AutoSubmitForm = true };
        return (new ReportsViewModel(api, files, session, settings, dialogs), api, dialogs, settings, directory);
    }

    private static void Cleanup(string directory)
    {
        try
        {
            if (Directory.Exists(directory))
                Directory.Delete(directory, recursive: true);
        }
        catch (IOException)
        {
        }
        catch (UnauthorizedAccessException)
        {
        }
    }

    [Fact]
    public async Task Preview_fills_table_chart_summary_and_request_parameters()
    {
        var (vm, api, _, _, directory) = Create();
        try
        {
            vm.SelectedType = vm.Types.First(x => x.Value == "downtime");
            vm.FromDate = new DateTimeOffset(2026, 11, 1, 0, 0, 0, TimeSpan.Zero);
            vm.ToDate = new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);

            await vm.PreviewCommand.ExecuteAsync(null);

            Assert.True(vm.HasPreview);
            Assert.False(vm.PreviewUnavailable);
            Assert.False(vm.PreviewEmpty);
            Assert.Equal("Отчёт по простоям", vm.PreviewTitle);
            Assert.Equal(2, vm.PreviewHeaders.Count);
            Assert.Single(vm.PreviewDisplayRows);
            Assert.Single(vm.PreviewBars);
            Assert.Single(vm.PreviewSummary);
            Assert.True(vm.HasChart);
            Assert.True(vm.HasSummary);
            Assert.Equal("downtime", api.LastPreviewRequest!.Type);
            Assert.Equal(new DateOnly(2026, 11, 1), api.LastPreviewRequest.From);
            Assert.Equal(new DateOnly(2026, 12, 1), api.LastPreviewRequest.To);
            Assert.Contains("PreviewReportAsync", api.Calls);
        }
        finally
        {
            Cleanup(directory);
        }
    }

    [Fact]
    public async Task Preview_columns_can_be_sorted_ascending_and_descending()
    {
        var (vm, api, _, _, directory) = Create();
        try
        {
            api.PreviewResult = new ReportPreview(
                "Простои",
                [new ReportColumn("equipment", "Оборудование", "string"), new ReportColumn("hours", "Часы", "number")],
                [
                    Row(("equipment", "Станок Б"), ("hours", "10")),
                    Row(("equipment", "Станок А"), ("hours", "2"))
                ],
                [new ReportSeriesItem("Станок Б", 10)],
                []);
            await vm.PreviewCommand.ExecuteAsync(null);

            await vm.SortPreviewCommand.ExecuteAsync("hours");

            Assert.Equal("2", vm.PreviewDisplayRows[0].Cells[1].Text);

            await vm.SortPreviewCommand.ExecuteAsync("hours");

            Assert.Equal("10", vm.PreviewDisplayRows[0].Cells[1].Text);
        }
        finally
        {
            Cleanup(directory);
        }
    }

    [Fact]
    public async Task Preview_can_be_grouped_by_column()
    {
        var (vm, api, _, _, directory) = Create();
        try
        {
            api.PreviewResult = new ReportPreview(
                "Простои",
                [new ReportColumn("workshop", "Цех", "string"), new ReportColumn("hours", "Часы", "number")],
                [
                    Row(("workshop", "Цех 1"), ("hours", "1")),
                    Row(("workshop", "Цех 1"), ("hours", "2")),
                    Row(("workshop", "Цех 2"), ("hours", "3"))
                ],
                [],
                []);
            await vm.PreviewCommand.ExecuteAsync(null);

            vm.SelectedGroup = vm.GroupOptions.First(x => x.Value == "workshop");

            Assert.Equal(5, vm.PreviewDisplayRows.Count);
            Assert.True(vm.PreviewDisplayRows[0].IsGroup);
            Assert.Contains("Цех 1", vm.PreviewDisplayRows[0].GroupTitle);
            Assert.Equal(2, vm.PreviewDisplayRows.Count(x => x.IsData && x.Cells[0].Text == "Цех 1"));
        }
        finally
        {
            Cleanup(directory);
        }
    }

    [Fact]
    public async Task Missing_preview_endpoint_is_reported_as_fallback()
    {
        var (vm, api, _, _, directory) = Create();
        try
        {
            api.Errors["PreviewReportAsync"] = new ApiException(404, "Not Found");

            await vm.PreviewCommand.ExecuteAsync(null);

            Assert.False(vm.HasPreview);
            Assert.True(vm.PreviewUnavailable);
            Assert.Contains("не поддерживает предпросмотр", vm.PreviewMessage);
            Assert.Null(vm.ErrorMessage);
        }
        finally
        {
            Cleanup(directory);
        }
    }

    [Fact]
    public async Task Template_save_apply_and_delete_are_persisted()
    {
        var (vm, _, _, settings, directory) = Create();
        try
        {
            vm.SelectedType = vm.Types.First(x => x.Value == "schedule");
            vm.SelectedFormat = vm.Formats.First(x => x.Value == "xlsx");

            await vm.SaveTemplateCommand.ExecuteAsync(null);

            var template = Assert.Single(vm.Templates);
            Assert.Equal("schedule", template.Type);
            Assert.Equal("xlsx", template.Format);
            Assert.True(vm.HasTemplates);
            Assert.True(vm.HasSelectedTemplate);
            var persisted = new AppSettings(settings.Path);
            persisted.Load();
            Assert.Single(persisted.ReportTemplates);

            vm.SelectedType = vm.Types.First(x => x.Value == "downtime");
            vm.SelectedFormat = vm.Formats.First(x => x.Value == "pdf");
            await vm.ApplyTemplateCommand.ExecuteAsync(null);

            Assert.Equal("schedule", vm.SelectedType!.Value);
            Assert.Equal("xlsx", vm.SelectedFormat!.Value);

            await vm.DeleteTemplateCommand.ExecuteAsync(null);

            Assert.Empty(vm.Templates);
            Assert.False(vm.HasTemplates);
            var afterDelete = new AppSettings(settings.Path);
            afterDelete.Load();
            Assert.Empty(afterDelete.ReportTemplates);
        }
        finally
        {
            Cleanup(directory);
        }
    }

    [Fact]
    public void Preview_is_available_only_for_tabular_report_types()
    {
        var (vm, _, _, _, directory) = Create();
        try
        {
            vm.SelectedType = vm.Types.First(x => x.Value == "requests");
            Assert.True(vm.CanPreview);
            vm.SelectedType = vm.Types.First(x => x.Value == "equipment");
            Assert.False(vm.CanPreview);
        }
        finally
        {
            Cleanup(directory);
        }
    }

    private static ReportPreviewRow Row(params (string Key, string Value)[] cells)
    {
        var values = new Dictionary<string, string?>(StringComparer.Ordinal);
        foreach (var (key, value) in cells)
            values[key] = value;
        return new ReportPreviewRow(values);
    }
}
