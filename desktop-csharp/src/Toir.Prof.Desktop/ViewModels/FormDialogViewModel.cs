using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using CommunityToolkit.Mvvm.Input;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class FormDialogViewModel : ViewModelBase
{
    private readonly Func<IReadOnlyDictionary<string, string?>, Task<string?>> _submit;

    public FormDialogViewModel(
        string title,
        IReadOnlyList<FormField> fields,
        Func<IReadOnlyDictionary<string, string?>, Task<string?>> submit,
        string submitText)
    {
        Title = title;
        Fields = fields;
        _submit = submit;
        SubmitText = submitText;
    }

    public event Action<bool>? CloseRequested;

    public string Title { get; }
    public IReadOnlyList<FormField> Fields { get; }
    public string SubmitText { get; }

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
                return;
            }
            CloseRequested?.Invoke(true);
        }
        catch (FormatException ex)
        {
            ErrorMessage = ex.Message;
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
        }
        catch (Exception)
        {
            ErrorMessage = "Не удалось сохранить изменения. Повторите попытку.";
        }
        finally
        {
            IsBusy = false;
        }
    }

    [RelayCommand]
    private void Cancel() => CloseRequested?.Invoke(false);
}
