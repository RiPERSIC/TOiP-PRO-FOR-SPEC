using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class EquipmentViewModel : PageViewModel
{
    private readonly IApiClient _api;
    private readonly INavigationService _navigation;
    private readonly IDialogService _dialogs;
    private readonly SessionService _session;

    public EquipmentViewModel(IApiClient api, INavigationService navigation, IDialogService dialogs, SessionService session)
    {
        _api = api;
        _navigation = navigation;
        _dialogs = dialogs;
        _session = session;
        StatusFilters =
        [
            new(null, "Все статусы"),
            new("active", "В работе"),
            new("repair", "В ремонте"),
            new("idle", "В простое"),
            new("decommissioned", "Списано")
        ];
        SelectedStatus = StatusFilters[0];
    }

    public override string Title => "Оборудование";

    public ObservableCollection<Equipment> Items { get; } = [];
    public List<FilterOption> StatusFilters { get; }
    public List<int> PageSizes { get; } = [25, 50, 100, 200];

    [ObservableProperty]
    private string search = "";

    [ObservableProperty]
    private FilterOption? selectedStatus;

    [ObservableProperty]
    private int page = 1;

    [ObservableProperty]
    private int pageSize = 50;

    [ObservableProperty]
    private int total;

    [ObservableProperty]
    private int totalPages = 1;

    [ObservableProperty]
    private bool isEmpty;

    public bool CanManage => _session.User?.CanManageDirectories == true;
    public bool HasNext => Page < TotalPages;
    public bool HasPrevious => Page > 1;
    public string PageLabel => $"{Page} / {TotalPages}";
    public string TotalLabel => $"Всего: {Total}";

    public override async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        if (IsBusy)
            return;
        IsBusy = true;
        ClearMessages();
        try
        {
            var result = await _api.GetEquipmentAsync(new EquipmentQuery
            {
                Page = Page,
                PageSize = PageSize,
                Search = string.IsNullOrWhiteSpace(Search) ? null : Search.Trim(),
                Status = SelectedStatus?.Value
            }, cancellationToken);
            Page = result.Page;
            Items.Clear();
            foreach (var item in result.Items)
                Items.Add(item);
            Total = result.Total;
            TotalPages = result.TotalPages;
            IsEmpty = Items.Count == 0;
            OnPropertyChanged(nameof(HasNext));
            OnPropertyChanged(nameof(HasPrevious));
            OnPropertyChanged(nameof(PageLabel));
            OnPropertyChanged(nameof(TotalLabel));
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
    private async Task SearchAsync()
    {
        Page = 1;
        await LoadAsync();
    }

    [RelayCommand]
    private async Task NextPageAsync()
    {
        if (HasNext)
        {
            Page++;
            await LoadAsync();
        }
    }

    [RelayCommand]
    private async Task PreviousPageAsync()
    {
        if (HasPrevious)
        {
            Page--;
            await LoadAsync();
        }
    }

    [RelayCommand]
    private void OpenEquipment(Equipment? item)
    {
        if (item is not null)
            _navigation.Navigate("equipment-detail", item.Id);
    }

    [RelayCommand]
    private async Task CreateEquipmentAsync()
    {
        if (!CanManage)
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
        var ok = await _dialogs.ShowFormAsync("Новое оборудование",
            EquipmentForms.Build(workshops),
            async values =>
            {
                await _api.CreateEquipmentAsync(EquipmentForms.ToInput(values));
                return null;
            }, "Добавить");
        if (ok)
        {
            StatusMessage = "Оборудование добавлено";
            await LoadAsync();
        }
    }
}
