using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using CommunityToolkit.Mvvm.Input;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class FormDialogViewModel : ViewModelBase
{
    private readonly Func<IReadOnlyDictionary<string, string?>, Task<string?>> _submit;
    private readonly FormDraftStore? _drafts;
    private readonly FormDraftOptions? _draft;
    private bool _draftSaved;

    public FormDialogViewModel(
        string title,
        IReadOnlyList<FormField> fields,
        Func<IReadOnlyDictionary<string, string?>, Task<string?>> submit,
        string submitText,
        FormDraftStore? drafts = null,
        FormDraftOptions? draft = null)
    {
        Title = title;
        Fields = fields;
        _submit = submit;
        SubmitText = submitText;
        _drafts = drafts;
        _draft = draft;
    }

    public event Action<bool>? CloseRequested;

    public string Title { get; }
    public IReadOnlyList<FormField> Fields { get; }
    public string SubmitText { get; }

    public IReadOnlyDictionary<string, string?> Values =>
        Fields.ToDictionary(x => x.Key, x => x.EffectiveValue);

    /// <summary>Сохраняет черновик при отмене или закрытии окна.</summary>
    public void SaveDraft()
    {
        if (_draft is null || _drafts is null || _draftSaved)
            return;
        _drafts.Save(_draft.Key, Values);
        _draftSaved = true;
    }

    [RelayCommand]
    private async Task SubmitAsync()
    {
        if (IsBusy)
            return;
        ClearMessages();
        foreach (var field in Fields)
        {
            if (field.Required && string.IsNullOrWhiteSpace(field.EffectiveValue))
            {
                ErrorMessage = $"Заполните поле «{field.Label}»";
                return;
            }
        }

        IsBusy = true;
        try
        {
            var values = Fields.ToDictionary(x => x.Key, x => x.EffectiveValue);
            var error = await _submit(values);
            if (!string.IsNullOrWhiteSpace(error))
            {
                ErrorMessage = error;
                SaveDraft();
                return;
            }
            if (_draft is not null)
                _drafts?.Remove(_draft.Key);
            _draftSaved = true;
            CloseRequested?.Invoke(true);
        }
        catch (FormatException ex)
        {
            ErrorMessage = ex.Message;
            SaveDraft();
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            SaveDraft();
        }
        catch (Exception)
        {
            ErrorMessage = "Не удалось сохранить изменения. Повторите попытку.";
            SaveDraft();
        }
        finally
        {
            IsBusy = false;
        }
    }

    [RelayCommand]
    private void Cancel()
    {
        SaveDraft();
        CloseRequested?.Invoke(false);
    }
}
