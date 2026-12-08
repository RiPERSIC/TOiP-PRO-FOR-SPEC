using CommunityToolkit.Mvvm.Input;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class MessageDialogViewModel : ViewModelBase
{
    public MessageDialogViewModel(string title, string message, string confirmText, string? cancelText)
    {
        Title = title;
        Message = message;
        ConfirmText = confirmText;
        CancelText = cancelText;
    }

    public event Action<bool>? CloseRequested;

    public string Title { get; }
    public string Message { get; }
    public string ConfirmText { get; }
    public string? CancelText { get; }
    public bool IsConfirm => CancelText is not null;

    [RelayCommand]
    private void Confirm() => CloseRequested?.Invoke(true);

    [RelayCommand]
    private void Cancel() => CloseRequested?.Invoke(false);
}
