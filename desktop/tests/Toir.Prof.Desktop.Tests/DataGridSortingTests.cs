using System.Reflection;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Media;
using Avalonia.Threading;
using Avalonia.VisualTree;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Toir.Prof.Desktop.Views;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

/// <summary>
/// Headless-проверка code-behind DataGrid: событие Sorting перенаправляется в VM,
/// а LoadingRow раскрашивает строки графика ТО.
/// </summary>
public sealed class DataGridSortingTests
{
    [AvaloniaFact]
    public async Task Equipment_grid_sorting_routes_to_view_model()
    {
        var api = new FakeApiClient
        {
            EquipmentItems =
            [
                TestData.Equipment(),
                TestData.Equipment() with
                {
                    Id = "EQ-002",
                    InventoryNumber = "INV-002",
                    Name = "Фрезерный станок",
                    Model = "6Р82"
                }
            ]
        };
        var viewModel = new EquipmentViewModel(api, new NavigationService(), new FakeDialogService(), Session());
        await viewModel.LoadAsync();

        var view = new EquipmentView { DataContext = viewModel };
        var window = new Window { Content = view, Width = 1280, Height = 720 };
        window.Show();
        Dispatcher.UIThread.RunJobs();
        try
        {
            var grid = view.GetVisualDescendants().OfType<DataGrid>().Single();
            var nameColumn = grid.Columns.Single(x => x.SortMemberPath == "name");

            var args = InvokeSorting(view, grid, nameColumn);

            Assert.True(args.Handled);
            Assert.Equal("name", viewModel.SortBy);
            Assert.Equal("asc", viewModel.SortDir);
            await WaitAsync(viewModel.SortCommand);
            Assert.NotNull(api.LastEquipmentQuery);
            Assert.Equal("name", api.LastEquipmentQuery!.SortBy);
            Assert.Equal("asc", api.LastEquipmentQuery.SortDir);

            var secondArgs = InvokeSorting(view, grid, nameColumn);
            Assert.True(secondArgs.Handled);
            Assert.Equal("desc", viewModel.SortDir);
            await WaitAsync(viewModel.SortCommand);
            Assert.Equal("desc", api.LastEquipmentQuery!.SortDir);
        }
        finally
        {
            window.Close();
        }
    }

    [AvaloniaFact]
    public async Task Schedule_grid_sorting_routes_to_view_model()
    {
        var api = new FakeApiClient();
        var viewModel = new ScheduleViewModel(api, new NavigationService(), new FakeDialogService(), Session());
        await viewModel.LoadAsync();

        var view = new ScheduleView { DataContext = viewModel };
        var window = new Window { Content = view, Width = 1280, Height = 720 };
        window.Show();
        Dispatcher.UIThread.RunJobs();
        try
        {
            var grid = view.GetVisualDescendants().OfType<DataGrid>().Single();
            var dateColumn = grid.Columns.Single(x => x.SortMemberPath == "plannedDate");

            var args = InvokeSorting(view, grid, dateColumn);

            Assert.True(args.Handled);
            Assert.Equal("plannedDate:desc", viewModel.SelectedSort?.Value);
            await WaitAsync(viewModel.SortCommand);
            var descending = api.ScheduleQueries.Last(x => x.SortBy == "plannedDate");
            Assert.Equal("desc", descending.SortDir);

            var secondArgs = InvokeSorting(view, grid, dateColumn);
            Assert.True(secondArgs.Handled);
            Assert.Equal("plannedDate:asc", viewModel.SelectedSort?.Value);
            await WaitAsync(viewModel.SortCommand);
            Assert.Equal("asc", api.ScheduleQueries.Last(x => x.SortBy == "plannedDate").SortDir);
        }
        finally
        {
            window.Close();
        }
    }

    [AvaloniaFact]
    public void Sorting_ignores_columns_without_sort_path()
    {
        var api = new FakeApiClient();
        var viewModel = new EquipmentViewModel(api, new NavigationService(), new FakeDialogService(), Session());
        var view = new EquipmentView { DataContext = viewModel };
        var window = new Window { Content = view, Width = 1280, Height = 720 };
        window.Show();
        Dispatcher.UIThread.RunJobs();
        try
        {
            var grid = view.GetVisualDescendants().OfType<DataGrid>().Single();
            var actionsColumn = grid.Columns.Single(x => x.Header?.ToString() == "Действия");

            var args = InvokeSorting(view, grid, actionsColumn);

            Assert.False(args.Handled);
            Assert.Equal("inventoryNumber", viewModel.SortBy);
            Assert.Equal("asc", viewModel.SortDir);
        }
        finally
        {
            window.Close();
        }
    }

    [AvaloniaFact]
    public void Schedule_loading_row_applies_due_colors()
    {
        var api = new FakeApiClient();
        var viewModel = new ScheduleViewModel(api, new NavigationService(), new FakeDialogService(), Session());
        var view = new ScheduleView { DataContext = viewModel };

        var overdue = TestData.Schedule() with
        {
            PlannedDate = DateOnly.FromDateTime(DateTime.Today.AddDays(-2)),
            Status = "planned"
        };
        var overdueRow = new DataGridRow { DataContext = overdue };
        InvokeLoadingRow(view, overdueRow);
        Assert.Equal(Color.Parse("#FEE4E2"), Assert.IsType<SolidColorBrush>(overdueRow.Background).Color);

        var soon = TestData.Schedule() with
        {
            PlannedDate = DateOnly.FromDateTime(DateTime.Today.AddDays(1)),
            Status = "planned"
        };
        var soonRow = new DataGridRow { DataContext = soon };
        InvokeLoadingRow(view, soonRow);
        Assert.Equal(Color.Parse("#FEF0C7"), Assert.IsType<SolidColorBrush>(soonRow.Background).Color);

        var later = TestData.Schedule() with
        {
            PlannedDate = DateOnly.FromDateTime(DateTime.Today.AddDays(20)),
            Status = "planned"
        };
        var laterRow = new DataGridRow { DataContext = later };
        InvokeLoadingRow(view, laterRow);
        Assert.Equal(Colors.Transparent, Assert.IsType<SolidColorBrush>(laterRow.Background).Color);
    }

    private static DataGridColumnEventArgs InvokeSorting(Control view, object? sender, DataGridColumn column)
    {
        var method = view.GetType()
            .GetMethod("OnSorting", BindingFlags.Instance | BindingFlags.NonPublic)
            ?? throw new InvalidOperationException("OnSorting не найден в code-behind");
        var args = new DataGridColumnEventArgs(column);
        method.Invoke(view, [sender, args]);
        return args;
    }

    private static void InvokeLoadingRow(Control view, DataGridRow row)
    {
        var method = view.GetType()
            .GetMethod("OnLoadingRow", BindingFlags.Instance | BindingFlags.NonPublic)
            ?? throw new InvalidOperationException("OnLoadingRow не найден в code-behind");
        method.Invoke(view, [null, new DataGridRowEventArgs(row)]);
    }

    private static async Task WaitAsync(IAsyncRelayCommand command)
    {
        if (command.ExecutionTask is { } task)
            await task;
    }

    private static SessionService Session()
    {
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User()));
        return session;
    }
}
