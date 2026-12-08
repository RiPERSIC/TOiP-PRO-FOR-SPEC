using System.Collections.ObjectModel;
using Avalonia;
using Avalonia.Threading;

namespace Toir.Prof.Desktop.Services;

public enum ToastKind
{
    Success,
    Error
}

public sealed record ToastMessage(Guid Id, string Text, bool IsError, DateTimeOffset CreatedAt);

/// <summary>
/// Всплывающие уведомления с автоскрытием через 2,5 секунды.
/// </summary>
public sealed class ToastService
{
    public static ToastService Instance { get; } = new();

    public event Action<string, ToastKind>? Shown;

    public ObservableCollection<ToastMessage> Items { get; } = [];

    public void Success(string? text) => Show(text, isError: false);

    public void Error(string? text) => Show(text, isError: true);

    public void Show(string? text, bool isError = false)
    {
        if (string.IsNullOrWhiteSpace(text))
            return;

        var trimmed = text.Trim();
        Shown?.Invoke(trimmed, isError ? ToastKind.Error : ToastKind.Success);

        if (Application.Current is null)
            return;

        if (Dispatcher.UIThread.CheckAccess())
            ShowCore(trimmed, isError);
        else
            Dispatcher.UIThread.Post(() => ShowCore(trimmed, isError));
    }

    public void Clear() => Items.Clear();

    private void ShowCore(string text, bool isError)
    {
        var toast = new ToastMessage(Guid.NewGuid(), text, isError, DateTimeOffset.Now);
        Items.Add(toast);

        var timer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2.5) };
        timer.Tick += (_, _) =>
        {
            timer.Stop();
            Items.Remove(toast);
        };
        timer.Start();
    }
}
