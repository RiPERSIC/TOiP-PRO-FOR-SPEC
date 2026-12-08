using Avalonia.Controls;
using Avalonia.Media;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.ViewModels;

namespace Toir.Prof.Desktop.Views;

public partial class ScheduleView : UserControl
{
    public ScheduleView()
    {
        InitializeComponent();
    }

    private void OnLoadingRow(object? sender, DataGridRowEventArgs e)
    {
        if (e.Row.DataContext is ScheduleEntry entry)
            e.Row.Background = new SolidColorBrush(Color.Parse(entry.RowBackground));
    }

    private void OnSorting(object? sender, DataGridColumnEventArgs e)
    {
        var path = e.Column.SortMemberPath;
        if (string.IsNullOrWhiteSpace(path) || DataContext is not ScheduleViewModel viewModel)
            return;
        if (viewModel.SortCommand.CanExecute(path))
        {
            viewModel.SortCommand.Execute(path);
            e.Handled = true;
        }
    }
}
