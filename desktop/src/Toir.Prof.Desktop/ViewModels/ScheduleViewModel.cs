using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class ScheduleViewModel : PageViewModel
{
    private readonly IApiClient _api;
    private readonly INavigationService _navigation;
    private readonly IDialogService _dialogs;
    private readonly SessionService _session;

    public ScheduleViewModel(IApiClient api, INavigationService navigation, IDialogService dialogs, SessionService session)
    {
        _api = api;
        _navigation = navigation;
        _dialogs = dialogs;
        _session = session;
        StatusFilters =
        [
            new(null, "Все статусы"),
            new("planned", "Запланировано"),
            new("assigned", "Назначено"),
            new("in_progress", "В работе"),
            new("done", "Выполнено"),
            new("canceled", "Отменено")
        ];
        ModeFilters =
        [
            new(null, "Все записи"),
            new("upcoming", "Ближайшие 7 дней"),
            new("overdue", "Просроченные")
        ];
        SelectedStatus = StatusFilters[0];
        SelectedMode = ModeFilters[0];
    }

    public override string Title => "График технического обслуживания";

    public ObservableCollection<ScheduleEntry> Items { get; } = [];
    public List<FilterOption> StatusFilters { get; }
    public List<FilterOption> ModeFilters { get; }

    [ObservableProperty]
    private string search = "";

    [ObservableProperty]
    private FilterOption? selectedStatus;

    [ObservableProperty]
    private FilterOption? selectedMode;

    [ObservableProperty]
    private DateTimeOffset? fromDate;

    [ObservableProperty]
    private DateTimeOffset? toDate;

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

    public bool CanManage => _session.User?.Role is "admin" or "engineer" or "master";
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
            PagedResult<ScheduleEntry> result;
            if (SelectedMode?.Value == "upcoming")
            {
                var items = await _api.GetScheduleUpcomingAsync(7, cancellationToken);
                result = new PagedResult<ScheduleEntry>(items, items.Count, 1, Math.Max(1, items.Count));
            }
            else if (SelectedMode?.Value == "overdue")
            {
                var items = await _api.GetScheduleOverdueAsync(cancellationToken);
                result = new PagedResult<ScheduleEntry>(items, items.Count, 1, Math.Max(1, items.Count));
            }
            else
            {
                result = await _api.GetScheduleAsync(new ScheduleQuery
                {
                    Page = Page,
                    PageSize = PageSize,
                    Search = string.IsNullOrWhiteSpace(Search) ? null : Search.Trim(),
                    Status = SelectedStatus?.Value,
                    From = FromDate is null ? null : DateOnly.FromDateTime(FromDate.Value.LocalDateTime),
                    To = ToDate is null ? null : DateOnly.FromDateTime(ToDate.Value.LocalDateTime)
                }, cancellationToken);
            }

            Page = result.Page;
            Items.Clear();
            foreach (var entry in result.Items)
                Items.Add(entry);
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
    private async Task ResetFiltersAsync()
    {
        Search = "";
        SelectedStatus = StatusFilters[0];
        SelectedMode = ModeFilters[0];
        FromDate = null;
        ToDate = null;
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
    private void OpenEquipment(ScheduleEntry? entry)
    {
        if (entry is not null)
            _navigation.Navigate("equipment-detail", entry.EquipmentId);
    }

    [RelayCommand]
    private async Task CreateAsync()
    {
        if (!CanManage)
            return;
        var options = await LoadOptionsAsync();
        if (options is null)
            return;
        var (equipment, types, brigades) = options.Value;
        if (equipment.Count == 0)
        {
            await _dialogs.ShowMessageAsync("График ТО", "Нет активного оборудования для планирования.");
            return;
        }
        var ok = await _dialogs.ShowFormAsync("Новая запись графика",
            BuildFields(equipment, types, brigades, null),
            async values =>
            {
                await _api.CreateScheduleAsync(ToInput(values));
                return null;
            }, "Запланировать");
        if (ok)
        {
            StatusMessage = "Запись добавлена в график";
            await LoadAsync();
        }
    }

    [RelayCommand]
    private async Task EditAsync(ScheduleEntry? entry)
    {
        if (!CanManage || entry is null)
            return;
        var options = await LoadOptionsAsync();
        if (options is null)
            return;
        var (equipment, types, brigades) = options.Value;
        var ok = await _dialogs.ShowFormAsync("Редактирование графика",
            BuildFields(equipment, types, brigades, entry),
            async values =>
            {
                await _api.UpdateScheduleAsync(entry.Id, ToInput(values));
                return null;
            }, "Сохранить");
        if (ok)
        {
            StatusMessage = "Запись графика сохранена";
            await LoadAsync();
        }
    }

    [RelayCommand]
    private async Task CreateRequestAsync(ScheduleEntry? entry)
    {
        if (!CanManage || entry is null)
            return;
        if (!await _dialogs.ConfirmAsync("Заявка из графика",
                $"Создать заявку по записи «{entry.Title}» на {entry.PlannedDate:dd.MM.yyyy}?"))
            return;
        try
        {
            var order = await _api.CreateRequestFromScheduleAsync(entry.Id);
            StatusMessage = $"Создана заявка {order.Number}";
            await LoadAsync();
            _navigation.Navigate("work-order", order.Id);
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.StatusCode == 409 ? $"{ex.UserMessage}. Обновите список." : ex.UserMessage;
        }
    }

    [RelayCommand]
    private async Task CancelEntryAsync(ScheduleEntry? entry)
    {
        if (!CanManage || entry is null)
            return;
        if (!await _dialogs.ConfirmAsync("Отмена записи", $"Отменить запись «{entry.Title}»?"))
            return;
        try
        {
            await _api.DeleteScheduleAsync(entry.Id);
            StatusMessage = "Запись отменена";
            await LoadAsync();
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
        }
    }

    private async Task<(List<Equipment> Equipment, List<MaintenanceType> Types, List<Brigade> Brigades)?> LoadOptionsAsync()
    {
        try
        {
            var equipmentTask = _api.GetEquipmentAsync(new EquipmentQuery { Page = 1, PageSize = 200, Status = "active" });
            var typesTask = _api.GetMaintenanceTypesAsync(true);
            var brigadesTask = _api.GetBrigadesAsync();
            await Task.WhenAll(equipmentTask, typesTask, brigadesTask);
            return ((await equipmentTask).Items, await typesTask, await brigadesTask);
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            return null;
        }
    }

    private static List<FormField> BuildFields(
        IReadOnlyList<Equipment> equipment,
        IReadOnlyList<MaintenanceType> types,
        IReadOnlyList<Brigade> brigades,
        ScheduleEntry? existing)
    {
        var equipmentOptions = equipment.Select(x => new ChoiceOption(x.Id, $"{x.Name} · {x.InventoryNumber}")).ToList();
        var typeOptions = types.Select(x => new ChoiceOption(x.Id, x.Display)).ToList();
        var brigadeOptions = brigades.Where(x => x.IsActive).Select(x => new ChoiceOption(x.Id, $"{x.Code} · {x.Name}")).ToList();
        var selectedEquipment = equipmentOptions.FirstOrDefault(x => x.Value == existing?.EquipmentId) ?? equipmentOptions.FirstOrDefault();
        var selectedType = typeOptions.FirstOrDefault(x => x.Value == existing?.MaintenanceTypeId) ?? typeOptions.FirstOrDefault();
        var selectedBrigade = brigadeOptions.FirstOrDefault(x => x.Value == existing?.BrigadeId);

        return
        [
            new() { Key = "equipmentId", Label = "Оборудование", Kind = FieldKind.Choice, Required = true, Options = equipmentOptions, SelectedOption = selectedEquipment },
            new() { Key = "maintenanceTypeId", Label = "Вид ТО", Kind = FieldKind.Choice, Required = true, Options = typeOptions, SelectedOption = selectedType },
            new()
            {
                Key = "plannedDate", Label = "Плановая дата", Kind = FieldKind.Date, Required = true,
                Value = existing?.PlannedDate.ToString("dd.MM.yyyy"), Placeholder = "ДД.ММ.ГГГГ"
            },
            new()
            {
                Key = "brigadeId", Label = "Бригада", Kind = FieldKind.Choice,
                Options = [new("", "— не назначена —"), .. brigadeOptions], SelectedOption = selectedBrigade ?? new("", "— не назначена —")
            },
            new() { Key = "note", Label = "Примечание", Kind = FieldKind.Multiline, Value = existing?.Note }
        ];
    }

    private static ScheduleInput ToInput(IReadOnlyDictionary<string, string?> values) => new()
    {
        EquipmentId = FormValues.Required(values, "equipmentId", "Оборудование"),
        MaintenanceTypeId = FormValues.Required(values, "maintenanceTypeId", "Вид ТО"),
        PlannedDate = FormValues.RequiredDate(values, "plannedDate", "Плановая дата"),
        BrigadeId = FormValues.Text(values, "brigadeId"),
        Note = FormValues.Text(values, "note")
    };
}
