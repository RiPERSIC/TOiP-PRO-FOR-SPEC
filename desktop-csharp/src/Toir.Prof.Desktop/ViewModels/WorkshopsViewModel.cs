using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class WorkshopsViewModel : PageViewModel
{
    private readonly IApiClient _api;
    private readonly IDialogService _dialogs;
    private readonly SessionService _session;

    public WorkshopsViewModel(IApiClient api, IDialogService dialogs, SessionService session)
    {
        _api = api;
        _dialogs = dialogs;
        _session = session;
    }

    public override string Title => "Цеха";

    public ObservableCollection<Workshop> Items { get; } = [];

    [ObservableProperty]
    private bool isEmpty;

    public bool CanCreate => _session.User?.Role == "admin";

    public override async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        if (IsBusy)
            return;
        IsBusy = true;
        ClearMessages();
        try
        {
            var items = await _api.GetWorkshopsAsync(cancellationToken);
            Items.Clear();
            foreach (var item in items)
                Items.Add(item);
            IsEmpty = Items.Count == 0;
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            IsEmpty = Items.Count == 0;
        }
        finally
        {
            IsBusy = false;
        }
    }

    [RelayCommand]
    private async Task RefreshAsync() => await LoadAsync();

    [RelayCommand]
    private async Task CreateAsync()
    {
        if (!CanCreate)
            return;
        var ok = await _dialogs.ShowFormAsync("Новый цех",
        [
            new() { Key = "code", Label = "Код", Required = true, Placeholder = "WS-4" },
            new() { Key = "name", Label = "Название", Required = true, Placeholder = "Цех №4" }
        ], async values =>
        {
            await _api.CreateWorkshopAsync(new WorkshopInput(
                FormValues.Required(values, "code", "Код"),
                FormValues.Required(values, "name", "Название")));
            return null;
        }, "Создать");
        if (ok)
        {
            StatusMessage = "Цех создан";
            await LoadAsync();
        }
    }
}
