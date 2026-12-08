using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.Tests;

public sealed class FakeDialogService : IDialogService
{
    public bool ConfirmResult { get; set; } = true;
    public bool FormResult { get; set; } = true;
    public CompleteInput? CompleteResult { get; set; }
    public bool AutoSubmitForm { get; set; }
    public int MessageCount { get; private set; }
    public int ConfirmCount { get; private set; }
    public int FormCount { get; private set; }
    public IReadOnlyList<FormField>? LastFields { get; private set; }
    public IReadOnlyDictionary<string, string?>? LastValues { get; private set; }
    public FormDraftOptions? LastDraft { get; private set; }
    public WorkOrderDetail? LastCompleteDetail { get; private set; }

    public Task ShowMessageAsync(string title, string message, string button = "Понятно")
    {
        MessageCount++;
        return Task.CompletedTask;
    }

    public Task<bool> ConfirmAsync(string title, string message, string confirm = "Подтвердить", string cancel = "Отмена")
    {
        ConfirmCount++;
        return Task.FromResult(ConfirmResult);
    }

    public async Task<bool> ShowFormAsync(
        string title,
        IReadOnlyList<FormField> fields,
        Func<IReadOnlyDictionary<string, string?>, Task<string?>> submit,
        string submitText = "Сохранить",
        FormDraftOptions? draft = null)
    {
        FormCount++;
        LastFields = fields;
        LastDraft = draft;
        if (!FormResult)
            return false;
        if (!AutoSubmitForm)
            return true;
        var values = fields.ToDictionary(
            x => x.Key,
            x => x.EffectiveValue);
        LastValues = values;
        var error = await submit(values);
        return string.IsNullOrWhiteSpace(error);
    }

    public Task<CompleteInput?> ShowCompleteAsync(WorkOrderDetail detail, IReadOnlyList<Material> materials)
    {
        LastCompleteDetail = detail;
        return Task.FromResult(CompleteResult);
    }
}

public sealed class FakeFilePickerService : IFilePickerService
{
    public bool SaveResult { get; set; } = true;
    public byte[]? LastContent { get; private set; }
    public string? LastName { get; private set; }
    public string? LastMimeType { get; private set; }

    public Task<bool> SaveFileAsync(byte[] content, string suggestedName, string mimeType, CancellationToken cancellationToken = default)
    {
        LastContent = content;
        LastName = suggestedName;
        LastMimeType = mimeType;
        return Task.FromResult(SaveResult);
    }
}
