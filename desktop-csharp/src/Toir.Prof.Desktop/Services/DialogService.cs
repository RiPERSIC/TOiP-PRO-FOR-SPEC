using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.ViewModels;
using Toir.Prof.Desktop.Views;

namespace Toir.Prof.Desktop.Services;

public sealed class DialogService : IDialogService
{
    public async Task ShowMessageAsync(string title, string message, string button = "Понятно")
    {
        var owner = FindOwner();
        var vm = new MessageDialogViewModel(title, message, button, null);
        var window = new MessageDialog { DataContext = vm };
        if (owner is null)
            return;
        await window.ShowDialog<bool>(owner);
    }

    public async Task<bool> ConfirmAsync(string title, string message, string confirm = "Подтвердить", string cancel = "Отмена")
    {
        var owner = FindOwner();
        var vm = new MessageDialogViewModel(title, message, confirm, cancel);
        var window = new MessageDialog { DataContext = vm };
        return owner is not null && await window.ShowDialog<bool>(owner);
    }

    public async Task<bool> ShowFormAsync(
        string title,
        IReadOnlyList<FormField> fields,
        Func<IReadOnlyDictionary<string, string?>, Task<string?>> submit,
        string submitText = "Сохранить")
    {
        var owner = FindOwner();
        var vm = new FormDialogViewModel(title, fields, submit, submitText);
        var window = new FormDialog { DataContext = vm };
        return owner is not null && await window.ShowDialog<bool>(owner);
    }

    public async Task<CompleteInput?> ShowCompleteAsync(WorkOrderDetail detail, IReadOnlyList<Material> materials)
    {
        var owner = FindOwner();
        var vm = new CompleteDialogViewModel(detail, materials);
        var window = new CompleteDialog { DataContext = vm };
        return owner is null ? null : await window.ShowDialog<CompleteInput?>(owner);
    }

    private static Window? FindOwner()
    {
        if (Application.Current?.ApplicationLifetime is not IClassicDesktopStyleApplicationLifetime desktop)
            return null;
        return desktop.Windows.FirstOrDefault(x => x.IsActive)
            ?? desktop.MainWindow
            ?? desktop.Windows.FirstOrDefault(x => x.IsVisible);
    }
}
