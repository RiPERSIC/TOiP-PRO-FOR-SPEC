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
    public List<int> PageSizes { get; } = [25, 50, 100];

    [ObservableProperty]
    private string search = "";

    [ObservableProperty]
    private string modelFilter = "";

    [ObservableProperty]
    private FilterOption? selectedStatus;

    [ObservableProperty]
    private int page = 1;

    [ObservableProperty]
    private int pageSize = 25;

    [ObservableProperty]
    private int total;

    [ObservableProperty]
    private int totalPages = 1;

    [ObservableProperty]
    private bool isEmpty;

    [ObservableProperty]
    private string sortBy = "inventoryNumber";

    [ObservableProperty]
    private string sortDir = "asc";

    public bool CanManage => _session.User?.CanManageDirectories == true;
    public bool HasNext => Page < TotalPages;
    public bool HasPrevious => Page > 1;
    public string PageLabel => $"{Page} / {TotalPages}";
    public string TotalLabel => $"Всего: {Total}";
    public string SortLabel => SortDir == "asc" ? "по возрастанию" : "по убыванию";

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
                Status = SelectedStatus?.Value,
                Model = string.IsNullOrWhiteSpace(ModelFilter) ? null : ModelFilter.Trim(),
                SortBy = SortBy,
                SortDir = SortDir
            }, cancellationToken);

            var hasModelFilter = !string.IsNullOrWhiteSpace(ModelFilter);
            var items = result.Items.AsEnumerable();
            // Сервер может игнорировать фильтр по модели и сортировку — применяем локально.
            if (hasModelFilter)
            {
                items = items.Where(x =>
                    x.Model.Contains(ModelFilter.Trim(), StringComparison.CurrentCultureIgnoreCase));
            }
            items = EquipmentSorter.Sort(items, SortBy, SortDir);

            Page = result.Page;
            Items.Clear();
            foreach (var item in items)
                Items.Add(item);
            // При локальной фильтрации серверный total учитывает отфильтрованные строки.
            Total = hasModelFilter ? Items.Count : result.Total;
            TotalPages = hasModelFilter ? 1 : result.TotalPages;
            IsEmpty = Items.Count == 0;
            RaisePageState();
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
    private async Task ResetFiltersAsync()
    {
        Search = "";
        ModelFilter = "";
        SelectedStatus = StatusFilters[0];
        SortBy = "inventoryNumber";
        SortDir = "asc";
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
    private async Task SortAsync(string? field)
    {
        if (string.IsNullOrWhiteSpace(field))
            return;
        if (SortBy == field)
            SortDir = SortDir == "asc" ? "desc" : "asc";
        else
        {
            SortBy = field;
            SortDir = field is "commissioningDate" ? "desc" : "asc";
        }
        Page = 1;
        OnPropertyChanged(nameof(SortLabel));
        await LoadAsync();
    }

    [RelayCommand]
    private void OpenEquipment(Equipment? item)
    {
        if (item is not null)
            _navigation.Navigate("equipment-detail", item.Id);
    }

    [RelayCommand]
    private void OpenHistory(Equipment? item)
    {
        if (item is not null)
            _navigation.Navigate("equipment-detail", item.Id, "history");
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
            }, "Добавить", new FormDraftOptions("equipment-create", "Новое оборудование"));
        if (ok)
        {
            await LoadAsync();
            StatusMessage = "Оборудование добавлено";
        }
    }

    [RelayCommand]
    private async Task EditEquipmentAsync(Equipment? item)
    {
        if (!CanManage || item is null)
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
        var ok = await _dialogs.ShowFormAsync("Редактирование оборудования",
            EquipmentForms.Build(workshops, item),
            async values =>
            {
                await _api.UpdateEquipmentAsync(item.Id, EquipmentForms.ToInput(values));
                return null;
            }, "Сохранить", new FormDraftOptions($"equipment-{item.Id}", item.Title));
        if (ok)
        {
            await LoadAsync();
            StatusMessage = "Оборудование сохранено";
        }
    }

    [RelayCommand]
    private async Task DeleteEquipmentAsync(Equipment? item)
    {
        if (!CanManage || item is null)
            return;
        if (!await _dialogs.ConfirmAsync("Удаление оборудования",
                $"Удалить оборудование «{item.Title}» (инв. № {item.InventoryNumber})? Действие необратимо.",
                "Удалить"))
            return;
        try
        {
            await _api.DeleteEquipmentAsync(item.Id);
            await LoadAsync();
            StatusMessage = "Оборудование удалено";
        }
        catch (ApiException ex) when (ex.StatusCode == 409)
        {
            ErrorMessage = "Невозможно удалить оборудование: по нему есть заявки или записи графика ТО. " +
                           "Закройте связанные документы и повторите.";
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
        }
    }

    private void RaisePageState()
    {
        OnPropertyChanged(nameof(HasNext));
        OnPropertyChanged(nameof(HasPrevious));
        OnPropertyChanged(nameof(PageLabel));
        OnPropertyChanged(nameof(TotalLabel));
    }
}
