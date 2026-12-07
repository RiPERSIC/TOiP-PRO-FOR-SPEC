using Avalonia.Controls;
using Avalonia.Input;
using Toir.Prof.Desktop.ViewModels;

namespace Toir.Prof.Desktop.Views;

public partial class LoginWindow : Window
{
    public LoginWindow()
    {
        InitializeComponent();
    }

    private void OnKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.Key != Key.Enter || DataContext is not LoginViewModel viewModel)
            return;
        if (viewModel.LoginCommand.CanExecute(null))
            viewModel.LoginCommand.Execute(null);
    }
}
