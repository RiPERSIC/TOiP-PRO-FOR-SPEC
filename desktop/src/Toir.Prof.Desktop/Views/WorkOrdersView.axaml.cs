using Avalonia.Controls;
using Avalonia.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.ViewModels;

namespace Toir.Prof.Desktop.Views;

public partial class WorkOrdersView : UserControl
{
    public WorkOrdersView()
    {
        InitializeComponent();
    }

    private void OnRowDoubleTapped(object? sender, TappedEventArgs e)
    {
        if (DataContext is WorkOrdersViewModel viewModel && sender is DataGrid grid &&
            grid.SelectedItem is WorkOrder order && viewModel.OpenOrderCommand.CanExecute(order))
            viewModel.OpenOrderCommand.Execute(order);
    }

    private void OnSorting(object? sender, DataGridColumnEventArgs e)
    {
        var path = e.Column.SortMemberPath;
        if (string.IsNullOrWhiteSpace(path) || DataContext is not WorkOrdersViewModel viewModel)
            return;
        if (viewModel.SortCommand.CanExecute(path))
        {
            viewModel.SortCommand.Execute(path);
            e.Handled = true;
        }
    }
}
