using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Threading;
using Toir.Prof.Desktop.ViewModels;

namespace Toir.Prof.Desktop.Views;

public partial class MainWindow : Window
{
    private readonly DispatcherTimer _idleTimer;

    public MainWindow()
    {
        InitializeComponent();
        _idleTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(1) };
        _idleTimer.Tick += OnIdleTick;
    }

    protected override void OnOpened(EventArgs e)
    {
        base.OnOpened(e);
        _idleTimer.Start();
    }

    protected override void OnClosed(EventArgs e)
    {
        _idleTimer.Stop();
        _idleTimer.Tick -= OnIdleTick;
        base.OnClosed(e);
    }

    private void OnIdleTick(object? sender, EventArgs e)
    {
        if (DataContext is ShellViewModel viewModel)
            viewModel.CheckIdle(DateTimeOffset.Now);
    }

    private void OnPointerMoved(object? sender, PointerEventArgs e)
    {
        if (DataContext is ShellViewModel viewModel)
            viewModel.NotifyActivity();
    }

    private void OnPointerPressed(object? sender, PointerPressedEventArgs e)
    {
        if (DataContext is ShellViewModel viewModel)
            viewModel.NotifyActivity();
    }

    private void OnWindowKeyDown(object? sender, KeyEventArgs e)
    {
        if (DataContext is not ShellViewModel viewModel)
            return;

        if (viewModel.IsLocked)
        {
            if (e.Key == Key.Enter && viewModel.UnlockCommand.CanExecute(null))
            {
                viewModel.UnlockCommand.Execute(null);
                e.Handled = true;
            }
            return;
        }

        viewModel.NotifyActivity();
    }
}
