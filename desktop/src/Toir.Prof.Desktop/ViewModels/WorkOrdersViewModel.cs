using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class WorkOrdersViewModel : PageViewModel, IParameterizedPage
{
    private readonly IApiClient _api;
    private readonly INavigationService _navigation;
    private readonly IDialogService _dialogs;
    private readonly SessionService _session;
    private readonly OperationQueue? _queue;
    private readonly FormDraftStore? _drafts;
    private bool _prefillHandled;

    public WorkOrdersViewModel(
        IApiClient api,
        INavigationService navigation,
        IDialogService dialogs,
        SessionService session,
        OperationQueue? queue = null,
        FormDraftStore? drafts = null)
    {
        _api = api;
        _navigation = navigation;
        _dialogs = dialogs;
        _session = session;
        _queue = queue;
        _drafts = drafts;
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
        RefreshPending();
    }

    public override string Title => "Заявки на ремонт";

    /// <summary>ID оборудования, если форма создания открыта из карточки оборудования.</summary>
    public string? Parameter { get; set; }

    public ObservableCollection<WorkOrder> Orders { get; } = [];
    public List<FilterOption> StatusFilters { get; }
    public List<FilterOption> PriorityFilters { get; }
    public List<FilterOption> TypeFilters { get; }
    public List<int> PageSizes { get; } = [25, 50, 100];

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

    [ObservableProperty]
    private int pendingCount;

    public bool CanCreate => _session.User?.CanCreateOrders == true;
    public bool HasNext => Page < TotalPages;
    public bool HasPrevious => Page > 1;
    public string PageLabel => $"{Page} / {TotalPages}";
    public string TotalLabel => $"Всего: {Total}";
    public bool HasPending => PendingCount > 0;
    public string PendingLabel => $"Отложенные операции: {PendingCount}";

    partial void OnPendingCountChanged(int value)
    {
        OnPropertyChanged(nameof(HasPending));
        OnPropertyChanged(nameof(PendingLabel));
    }

    public override async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        await LoadPageAsync(cancellationToken);

        if (!_prefillHandled && !string.IsNullOrWhiteSpace(Parameter))
        {
            _prefillHandled = true;
            var equipmentId = Parameter;
            Parameter = null;
            await CreateOrderCoreAsync(equipmentId);
        }
        else
        {
            _prefillHandled = false;
        }

        if (HasPending)
            await FlushPendingAsync(silent: true);
    }

    private async Task LoadPageAsync(CancellationToken cancellationToken)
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
        {
            SortOrder = SortOrder == "asc" ? "desc" : "asc";
        }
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
    private Task CreateOrderAsync() => CreateOrderCoreAsync(null);

    [RelayCommand]
    private async Task SendPendingAsync()
    {
        await FlushPendingAsync(silent: false);
        await LoadPageAsync(CancellationToken.None);
    }

    [RelayCommand]
    private void DismissPending()
    {
        _queue?.Clear();
        RefreshPending();
    }

    private async Task CreateOrderCoreAsync(string? equipmentId)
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
        var queuedOffline = false;
        var equipmentOptions = equipment.Items.Select(x => new ChoiceOption(x.Id, $"{x.Name} · {x.InventoryNumber}")).ToList();
        var preselected = equipmentOptions.FirstOrDefault(x => x.Value == equipmentId) ?? equipmentOptions[0];
        var typeOptions = types.Select(x => new ChoiceOption(x.Id, x.Display)).ToList();
        var brigadeOptions = brigades.Where(x => x.IsActive).Select(x => new ChoiceOption(x.Id, $"{x.Code} · {x.Name}")).ToList();
        var fields = new List<FormField>
        {
            new()
            {
                Key = "equipmentId", Label = "Оборудование", Kind = FieldKind.Choice, Required = true,
                Options = equipmentOptions,
                SelectedOption = preselected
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

            var input = new WorkOrderInput
            {
                EquipmentId = FormValues.Required(values, "equipmentId", "Оборудование"),
                MaintenanceTypeId = FormValues.Text(values, "maintenanceTypeId"),
                Type = type,
                Priority = FormValues.Required(values, "priority", "Приоритет"),
                Description = FormValues.Required(values, "description", "Описание"),
                Reason = reason,
                BrigadeId = FormValues.Text(values, "brigadeId"),
                PlannedStart = start,
                PlannedEnd = end
            };

            try
            {
                var order = await _api.CreateWorkOrderAsync(input);
                createdId = order.Id;
                return null;
            }
            catch (ApiException ex) when (ex.StatusCode == 0)
            {
                if (_queue is null)
                    throw;
                _queue.Add(input, $"Заявка · {preselected.Label}");
                queuedOffline = true;
                RefreshPending();
                return null;
            }
        }, "Создать заявку", new FormDraftOptions("work-order-create", "Новая заявка"));

        if (!ok)
            return;

        if (queuedOffline)
        {
            StatusMessage = "Нет связи с сервером. Заявка сохранена в очередь и будет отправлена автоматически.";
            return;
        }

        StatusMessage = "Заявка создана";
        await LoadPageAsync(CancellationToken.None);
        if (createdId is not null)
            _navigation.Navigate("work-order", createdId);
    }

    private void RefreshPending() => PendingCount = _queue?.Load().Count ?? 0;

    private async Task FlushPendingAsync(bool silent)
    {
        if (_queue is null)
            return;

        var pending = _queue.Load();
        if (pending.Count == 0)
        {
            RefreshPending();
            return;
        }

        var sent = 0;
        foreach (var item in pending)
        {
            try
            {
                await _api.CreateWorkOrderAsync(item.Input);
                _queue.Remove(item.Id);
                sent++;
            }
            catch (ApiException ex) when (ex.StatusCode == 0 || ex.StatusCode >= 500)
            {
                break;
            }
            catch (ApiException)
            {
                // Некорректная операция не будет отправлена никогда — убираем из очереди.
                _queue.Remove(item.Id);
            }
            catch (Exception ex)
            {
                DesktopLog.Warn("Не удалось отправить отложенную операцию", ex);
                break;
            }
        }

        RefreshPending();
        if (sent > 0)
            StatusMessage = sent == 1
                ? "Отложенная заявка отправлена"
                : $"Отправлено отложенных заявок: {sent}";
        else if (!silent && HasPending)
            ErrorMessage = "Сервер недоступен. Отложенные заявки останутся в очереди.";
    }
}
