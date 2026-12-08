using Toir.Prof.Desktop.Models;

namespace Toir.Prof.Desktop.Services;

public interface IDialogService
{
    Task ShowMessageAsync(string title, string message, string button = "Понятно");
    Task<bool> ConfirmAsync(string title, string message, string confirm = "Подтвердить", string cancel = "Отмена");
    Task<bool> ShowFormAsync(
        string title,
        IReadOnlyList<FormField> fields,
        Func<IReadOnlyDictionary<string, string?>, Task<string?>> submit,
        string submitText = "Сохранить",
        FormDraftOptions? draft = null);
    Task<CompleteInput?> ShowCompleteAsync(WorkOrderDetail detail, IReadOnlyList<Material> materials);
}
