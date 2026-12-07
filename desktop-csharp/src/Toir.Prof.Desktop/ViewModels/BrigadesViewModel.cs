using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class BrigadesViewModel : PageViewModel
{
    private readonly IApiClient _api;
    private readonly IDialogService _dialogs;
    private readonly INavigationService _navigation;
    private readonly SessionService _session;

    public BrigadesViewModel(IApiClient api, IDialogService dialogs, INavigationService navigation, SessionService session)
    {
        _api = api;
        _dialogs = dialogs;
        _navigation = navigation;
        _session = session;
    }

    public override string Title => "Бригады";

    public ObservableCollection<Brigade> Items { get; } = [];

    [ObservableProperty]
    private bool isEmpty;

    public bool CanCreate => _session.User?.Role is "admin" or "master";
    public bool CanSetLeader => _session.User?.Role is "admin" or "master";

    public override async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        if (IsBusy)
            return;
        IsBusy = true;
        ClearMessages();
        try
        {
            var brigades = await _api.GetBrigadesAsync(cancellationToken);
            Items.Clear();
            foreach (var brigade in brigades)
                Items.Add(brigade);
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
        List<Workshop> workshops;
        try
        {
            workshops = await _api.GetWorkshopsAsync();
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            return;
        }
        var options = workshops.Select(x => new ChoiceOption(x.Id, x.Display)).ToList();
        if (options.Count == 0)
        {
            await _dialogs.ShowMessageAsync("Бригады", "Сначала создайте цех.");
            return;
        }
        var ok = await _dialogs.ShowFormAsync("Новая бригада",
        [
            new() { Key = "code", Label = "Код / краткое имя", Required = true, Placeholder = "Бригада №4" },
            new() { Key = "name", Label = "Название", Required = true, Placeholder = "Слесари-ремонтники" },
            new() { Key = "specialization", Label = "Специализация", Required = true, Placeholder = "Механики" },
            new() { Key = "workshopId", Label = "Цех", Kind = FieldKind.Choice, Required = true, Options = options, SelectedOption = options[0] },
            new() { Key = "isActive", Label = "Активна", Kind = FieldKind.Bool, BoolValue = true }
        ], async values =>
        {
            await _api.CreateBrigadeAsync(new BrigadeInput(
                FormValues.Required(values, "code", "Код"),
                FormValues.Required(values, "name", "Название"),
                FormValues.Required(values, "specialization", "Специализация"),
                FormValues.Required(values, "workshopId", "Цех"),
                FormValues.Flag(values, "isActive")));
            return null;
        }, "Создать");
        if (ok)
        {
            StatusMessage = "Бригада создана";
            await LoadAsync();
        }
    }

    [RelayCommand]
    private async Task SetLeaderAsync(Brigade? brigade)
    {
        if (!CanSetLeader || brigade is null)
            return;
        var options = new List<ChoiceOption> { new("", "— снять бригадира —") };
        options.AddRange(brigade.Members.Select(x => new ChoiceOption(x.Id, $"{x.FullName} · {x.Position}")));
        var selected = options.FirstOrDefault(x => x.Value == brigade.LeaderId) ?? options[0];
        var ok = await _dialogs.ShowFormAsync("Бригадир",
        [
            new()
            {
                Key = "leaderId", Label = "Бригадир", Kind = FieldKind.Choice,
                Options = new List<ChoiceOption>(options), SelectedOption = selected,
                Help = "Выбирается из состава бригады"
            }
        ], async values =>
        {
            var leader = FormValues.Text(values, "leaderId");
            await _api.SetBrigadeLeaderAsync(brigade.Id, leader);
            return null;
        }, "Назначить");
        if (ok)
        {
            StatusMessage = "Бригадир обновлён";
            await LoadAsync();
        }
    }

    [RelayCommand]
    private void OpenOrders(Brigade? brigade)
    {
        if (brigade is not null)
            _navigation.Navigate("work-orders");
    }
}
