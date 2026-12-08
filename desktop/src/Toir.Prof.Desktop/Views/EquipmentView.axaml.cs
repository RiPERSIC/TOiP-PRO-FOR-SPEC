using Avalonia.Controls;
using Avalonia.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.ViewModels;

namespace Toir.Prof.Desktop.Views;

public partial class EquipmentView : UserControl
{
    public EquipmentView()
    {
        InitializeComponent();
    }

    private void OnRowDoubleTapped(object? sender, TappedEventArgs e)
    {
        if (DataContext is EquipmentViewModel viewModel && sender is DataGrid grid &&
            grid.SelectedItem is Equipment item && viewModel.OpenEquipmentCommand.CanExecute(item))
            viewModel.OpenEquipmentCommand.Execute(item);
    }

    private void OnSorting(object? sender, DataGridColumnEventArgs e)
    {
        var path = e.Column.SortMemberPath;
        if (string.IsNullOrWhiteSpace(path) || DataContext is not EquipmentViewModel viewModel)
            return;
        if (viewModel.SortCommand.CanExecute(path))
        {
            viewModel.SortCommand.Execute(path);
            e.Handled = true;
        }
    }
}
