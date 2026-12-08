using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.ViewModels;
using Toir.Prof.Desktop.Views;

namespace Toir.Prof.Desktop.Services;

public sealed class DialogService : IDialogService
{
    private readonly FormDraftStore? _drafts;

    public DialogService(FormDraftStore? drafts = null)
    {
        _drafts = drafts;
    }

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
        string submitText = "Сохранить",
        FormDraftOptions? draft = null)
    {
        var owner = FindOwner();
        if (owner is null)
            return false;

        if (draft is not null && _drafts is not null)
            await RestoreDraftAsync(owner, draft, fields);

        var vm = new FormDialogViewModel(title, fields, submit, submitText, _drafts, draft);
        var window = new FormDialog { DataContext = vm };
        var result = await window.ShowDialog<bool>(owner);
        if (!result)
            vm.SaveDraft();
        return result;
    }

    public async Task<CompleteInput?> ShowCompleteAsync(WorkOrderDetail detail, IReadOnlyList<Material> materials)
    {
        var owner = FindOwner();
        var vm = new CompleteDialogViewModel(detail, materials);
        var window = new CompleteDialog { DataContext = vm };
        return owner is null ? null : await window.ShowDialog<CompleteInput?>(owner);
    }

    private async Task RestoreDraftAsync(Window owner, FormDraftOptions draft, IReadOnlyList<FormField> fields)
    {
        var saved = _drafts!.Load(draft.Key);
        if (saved is null || saved.Count == 0)
            return;

        var question = new MessageDialogViewModel(
            "Восстановить черновик",
            $"Найдены сохранённые данные формы «{draft.Title}». Восстановить их?",
            "Восстановить",
            "Начать заново");
        var dialog = new MessageDialog { DataContext = question };
        if (!await dialog.ShowDialog<bool>(owner))
        {
            _drafts.Remove(draft.Key);
            return;
        }

        foreach (var field in fields)
        {
            if (!saved.TryGetValue(field.Key, out var value) || value is null)
                continue;
            if (field.Kind == FieldKind.Choice)
            {
                var option = field.Options.FirstOrDefault(x => x.Value == value);
                if (option is not null)
                    field.SelectedOption = option;
            }
            else if (field.Kind == FieldKind.Bool)
            {
                field.BoolValue = value == "true";
            }
            else
            {
                field.Value = value;
            }
        }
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
