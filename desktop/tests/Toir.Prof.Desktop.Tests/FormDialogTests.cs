using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Toir.Prof.Desktop.ViewModels;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

/// <summary>DT-14: черновики форм сохраняются при ошибке и отмене, удаляются после успеха.</summary>
public sealed class FormDialogTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "toir-drafts-" + Guid.NewGuid().ToString("N"));
    private readonly FormDraftStore _store;

    public FormDialogTests()
    {
        _store = new FormDraftStore(_directory);
    }

    public void Dispose()
    {
        try
        {
            if (Directory.Exists(_directory))
                Directory.Delete(_directory, recursive: true);
        }
        catch (IOException)
        {
        }
        catch (UnauthorizedAccessException)
        {
        }
    }

    [Fact]
    public async Task Submit_error_saves_draft_with_entered_values()
    {
        var fields = new List<FormField>
        {
            new() { Key = "description", Label = "Описание", Required = true, Value = "Заменить подшипник" },
            new() { Key = "priority", Label = "Приоритет", Value = "high" }
        };
        var vm = new FormDialogViewModel(
            "Новая заявка",
            fields,
            _ => throw new FormatException("Сервер недоступен"),
            "Создать",
            _store,
            new FormDraftOptions("work-order-create", "Новая заявка"));

        await vm.SubmitCommand.ExecuteAsync(null);

        Assert.Contains("недоступен", vm.ErrorMessage);
        Assert.True(_store.Has("work-order-create"));
        var draft = _store.Load("work-order-create");
        Assert.NotNull(draft);
        Assert.Equal("Заменить подшипник", draft!["description"]);
        Assert.Equal("high", draft["priority"]);
    }

    [Fact]
    public async Task Cancel_saves_draft()
    {
        var fields = new List<FormField>
        {
            new() { Key = "model", Label = "Модель", Value = "16К20" }
        };
        var vm = new FormDialogViewModel("Оборудование", fields, _ => Task.FromResult<string?>(null),
            "Сохранить", _store, new FormDraftOptions("equipment-create", "Оборудование"));
        var closed = false;
        vm.CloseRequested += result => closed = !result;

        vm.CancelCommand.Execute(null);

        Assert.True(closed);
        Assert.True(_store.Has("equipment-create"));
        Assert.Equal("16К20", _store.Load("equipment-create")!["model"]);
    }

    [Fact]
    public async Task Successful_submit_removes_old_draft()
    {
        _store.Save("equipment-create", new Dictionary<string, string?> { ["model"] = "old" });
        var fields = new List<FormField>
        {
            new() { Key = "model", Label = "Модель", Value = "16К20" }
        };
        var vm = new FormDialogViewModel("Оборудование", fields, _ => Task.FromResult<string?>(null),
            "Сохранить", _store, new FormDraftOptions("equipment-create", "Оборудование"));
        var closed = false;
        vm.CloseRequested += result => closed = result;

        await vm.SubmitCommand.ExecuteAsync(null);

        Assert.True(closed);
        Assert.False(_store.Has("equipment-create"));
    }

    [Fact]
    public async Task Required_field_error_does_not_call_submit()
    {
        var submitted = false;
        var vm = new FormDialogViewModel("Новая заявка",
            [new FormField { Key = "description", Label = "Описание", Required = true }],
            _ =>
            {
                submitted = true;
                return Task.FromResult<string?>(null);
            }, "Создать", _store, new FormDraftOptions("empty", "Новая заявка"));

        await vm.SubmitCommand.ExecuteAsync(null);

        Assert.False(submitted);
        Assert.Contains("Описание", vm.ErrorMessage);
        Assert.False(vm.IsBusy);
    }

    [Fact]
    public void Draft_store_roundtrip_and_missing_key()
    {
        Assert.Null(_store.Load("unknown"));
        Assert.True(_store.Save("form/with spaces", new Dictionary<string, string?> { ["a"] = "1" }));
        Assert.True(_store.Has("form/with spaces"));
        Assert.Equal("1", _store.Load("form/with spaces")!["a"]);

        _store.Remove("form/with spaces");

        Assert.False(_store.Has("form/with spaces"));
    }
}
