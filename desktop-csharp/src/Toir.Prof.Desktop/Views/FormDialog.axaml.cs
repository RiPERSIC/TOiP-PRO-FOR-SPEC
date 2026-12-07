using Avalonia.Controls;
using Toir.Prof.Desktop.ViewModels;

namespace Toir.Prof.Desktop.Views;

public partial class FormDialog : Window
{
    public FormDialog()
    {
        InitializeComponent();
        DataContextChanged += OnDataContextChanged;
    }

    private void OnDataContextChanged(object? sender, EventArgs e)
    {
        if (DataContext is FormDialogViewModel viewModel)
            viewModel.CloseRequested += OnCloseRequested;
    }

    private void OnCloseRequested(bool result) => Close(result);
}
