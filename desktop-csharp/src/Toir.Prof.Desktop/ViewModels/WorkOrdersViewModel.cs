using System.Collections.ObjectModel;
using System.Globalization;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class WorkOrdersViewModel : PageViewModel
{
    private readonly IApiClient _api;
    private readonly INavigationService _navigation;
    private readonly IDialogService _dialogs;
    private readonly SessionService _session;

    public WorkOrdersViewModel(IApiClient api, INavigationService navigation, IDialogService dialogs, SessionService session)
    {
        _api = api;
        _navigation = navigation;
        _dialogs = dialogs;
        _session = session;
        StatusFilters =
        [
            new(null, "Все статусы"),
            new("created", "Создана"),
            new("assigned", "Назначена"),
            new("in_progress", "В работе"),
            new("awaiting_parts", "Ожидает материалов"),
            new("completed", "Выполнена · приёмка"),
            new("closed", "Закрыта"),
            new("canceled", "Отменена")
        ];
        PriorityFilters =
        [
            new(null, "Все приоритеты"),
            new("low", "Низкий"),
            new("medium", "Средний"),
            new("high", "Высокий"),
            new("critical", "Критический")
        ];
        TypeFilters =
        [
            new(null, "Все типы"),
            new("planned", "Плановая"),
            new("emergency", "Аварийная"),
            new("current", "Текущая")
        ];
        SelectedStatus = StatusFilters[0];
        SelectedPriority = PriorityFilters[0];
        SelectedType = TypeFilters[0];
    }

    public override string Title => "Заявки на ремонт";

    public ObservableCollection<WorkOrder> Orders { get; } = [];
    public List<FilterOption> StatusFilters { get; }
    public List<FilterOption> PriorityFilters { get; }
    public List<FilterOption> TypeFilters { get; }
    public List<int> PageSizes { get; } = [25, 50, 100, 200];

    [ObservableProperty]
    private string search = "";

    [ObservableProperty]
    private FilterOption? selectedStatus;

    [ObservableProperty]
    private FilterOption? selectedPriority;

    [ObservableProperty]
    private FilterOption? selectedType;

    [ObservableProperty]
    private bool overdueOnly;

    [ObservableProperty]
    private int page = 1;

    [ObservableProperty]
    private int pageSize = 25;

    [ObservableProperty]
    private int total;

    [ObservableProperty]
    private int totalPages = 1;

    [ObservableProperty]
    private string sort = "createdAt";

    [ObservableProperty]
    private string sortOrder = "desc";

    [ObservableProperty]
    private bool isEmpty;

    public bool CanCreate => _session.User?.CanCreateOrders == true;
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
            var result = await _api.GetWorkOrdersAsync(new WorkOrderQuery
            {
                Page = Page,
                PageSize = PageSize,
                Search = string.IsNullOrWhiteSpace(Search) ? null : Search.Trim(),
                Status = SelectedStatus?.Value,
                Priority = SelectedPriority?.Value,
                Type = SelectedType?.Value,
                Overdue = OverdueOnly,
                Sort = Sort,
                Order = SortOrder
            }, cancellationToken);

            if (result.Page != Page)
                Page = result.Page;
            Orders.Clear();
            foreach (var order in result.Items)
                Orders.Add(order);
            Total = result.Total;
            TotalPages = result.TotalPages;
            IsEmpty = Orders.Count == 0;
            OnPropertyChanged(nameof(HasNext));
            OnPropertyChanged(nameof(HasPrevious));
            OnPropertyChanged(nameof(PageLabel));
            OnPropertyChanged(nameof(TotalLabel));
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            IsEmpty = Orders.Count == 0;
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
        SelectedPriority = PriorityFilters[0];
        SelectedType = TypeFilters[0];
        OverdueOnly = false;
        Page = 1;
        await LoadAsync();
    }

    [RelayCommand]
    private async Task NextPageAsync()
    {
        if (!HasNext)
            return;
        Page++;
        await LoadAsync();
    }

    [RelayCommand]
    private async Task PreviousPageAsync()
    {
        if (!HasPrevious)
            return;
        Page--;
        await LoadAsync();
    }

    [RelayCommand]
    private async Task SortAsync(string? field)
    {
        if (string.IsNullOrWhiteSpace(field))
            return;
        if (Sort == field)
            SortOrder = SortOrder == "asc" ? "desc" : "asc";
        else
        {
            Sort = field;
            SortOrder = field is "priority" or "plannedStart" or "plannedEnd" or "actualEnd" or "createdAt" ? "desc" : "asc";
        }
        Page = 1;
        await LoadAsync();
    }

    [RelayCommand]
    private void OpenOrder(WorkOrder? order)
    {
        if (order is not null)
            _navigation.Navigate("work-order", order.Id);
    }

    [RelayCommand]
    private async Task CreateOrderAsync()
    {
        if (!CanCreate)
            return;
        ClearMessages();
        PagedResult<Equipment> equipment;
        List<MaintenanceType> types;
        List<Brigade> brigades;
        try
        {
            var equipmentTask = _api.GetEquipmentAsync(new EquipmentQuery { Page = 1, PageSize = 200, Status = "active" });
            var typesTask = _api.GetMaintenanceTypesAsync(true);
            var brigadesTask = _api.GetBrigadesAsync();
            await Task.WhenAll(equipmentTask, typesTask, brigadesTask);
            equipment = await equipmentTask;
            types = await typesTask;
            brigades = await brigadesTask;
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            return;
        }

        if (equipment.Items.Count == 0)
        {
            await _dialogs.ShowMessageAsync("Новая заявка", "Нет активного оборудования, доступного для создания заявки.");
            return;
        }

        string? createdId = null;
        var equipmentOptions = equipment.Items.Select(x => new ChoiceOption(x.Id, $"{x.Name} · {x.InventoryNumber}")).ToList();
        var typeOptions = types.Select(x => new ChoiceOption(x.Id, x.Display)).ToList();
        var brigadeOptions = brigades.Where(x => x.IsActive).Select(x => new ChoiceOption(x.Id, $"{x.Code} · {x.Name}")).ToList();
        var fields = new List<FormField>
        {
            new()
            {
                Key = "equipmentId", Label = "Оборудование", Kind = FieldKind.Choice, Required = true,
                Options = equipmentOptions,
                SelectedOption = equipmentOptions.First()
            },
            new()
            {
                Key = "maintenanceTypeId", Label = "Вид ТО", Kind = FieldKind.Choice,
                Options = [new("", "— без вида ТО —"), .. typeOptions],
                SelectedOption = new("", "— без вида ТО —")
            },
            new()
            {
                Key = "type", Label = "Тип заявки", Kind = FieldKind.Choice, Required = true,
                Options = [new("planned", "Плановая"), new("current", "Текущая"), new("emergency", "Аварийная")],
                SelectedOption = new("planned", "Плановая")
            },
            new()
            {
                Key = "priority", Label = "Приоритет", Kind = FieldKind.Choice, Required = true,
                Options = [new("low", "Низкий"), new("medium", "Средний"), new("high", "Высокий"), new("critical", "Критический")],
                SelectedOption = new("medium", "Средний")
            },
            new() { Key = "description", Label = "Описание", Kind = FieldKind.Multiline, Required = true, Placeholder = "Что требуется сделать" },
            new() { Key = "reason", Label = "Причина", Kind = FieldKind.Multiline, Help = "Обязательна для аварийной заявки" },
            new()
            {
                Key = "brigadeId", Label = "Бригада", Kind = FieldKind.Choice,
                Options = [new("", "— назначить позже —"), .. brigadeOptions],
                SelectedOption = new("", "— назначить позже —")
            },
            new() { Key = "plannedStart", Label = "Плановое начало", Placeholder = "ДД.ММ.ГГГГ ЧЧ:ММ", Help = "Пусто — через минуту" },
            new() { Key = "plannedEnd", Label = "Плановое окончание", Placeholder = "ДД.ММ.ГГГГ ЧЧ:ММ", Help = "Пусто — начало + 8 часов" }
        };

        var ok = await _dialogs.ShowFormAsync("Новая заявка", fields, async values =>
        {
            var type = FormValues.Required(values, "type", "Тип заявки");
            var reason = FormValues.Text(values, "reason");
            if (type == "emergency" && string.IsNullOrWhiteSpace(reason))
                throw new FormatException("Для аварийной заявки укажите причину");
            var start = FormValues.OptionalInstant(values, "plannedStart", "Плановое начало");
            var end = FormValues.OptionalInstant(values, "plannedEnd", "Плановое окончание");
            if (start is not null && end is not null && end <= start)
                throw new FormatException("Плановое окончание должно быть позже начала");
            var brigade = FormValues.Text(values, "brigadeId");
            var order = await _api.CreateWorkOrderAsync(new WorkOrderInput
            {
                EquipmentId = FormValues.Required(values, "equipmentId", "Оборудование"),
                MaintenanceTypeId = FormValues.Text(values, "maintenanceTypeId"),
                Type = type,
                Priority = FormValues.Required(values, "priority", "Приоритет"),
                Description = FormValues.Required(values, "description", "Описание"),
                Reason = reason,
                BrigadeId = brigade,
                PlannedStart = start,
                PlannedEnd = end
            });
            createdId = order.Id;
            return null;
        }, "Создать заявку");

        if (ok)
        {
            StatusMessage = "Заявка создана";
            await LoadAsync();
            if (createdId is not null)
                _navigation.Navigate("work-order", createdId);
        }
    }
}
