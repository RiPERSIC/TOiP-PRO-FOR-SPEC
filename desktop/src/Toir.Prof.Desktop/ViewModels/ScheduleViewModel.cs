using System.Collections.ObjectModel;
using System.Globalization;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed record CalendarDay(
    DateOnly Date,
    string DayNumber,
    int Count,
    bool IsCurrentMonth,
    bool IsToday,
    bool IsSelected,
    bool HasOverdue,
    bool HasSoon)
{
    public bool HasItems => Count > 0;

    public string CountLabel => Count > 9 ? "9+" : Count.ToString();

    public string Background => HasOverdue
        ? "#FEE4E2"
        : HasSoon
            ? "#FEF0C7"
            : IsSelected
                ? "#DCEBFA"
                : "Transparent";

    public string Foreground => IsCurrentMonth ? "#183B56" : "#9CA3AF";

    public string Tooltip => Count == 0
        ? Date.ToString("dd.MM.yyyy")
        : $"{Date:dd.MM.yyyy}: записей {Count}";
}

public sealed partial class ScheduleViewModel : PageViewModel, IAutoRefreshPage
{
    private static readonly TimeSpan AutoRefreshInterval = TimeSpan.FromSeconds(60);
    private static readonly CultureInfo Russian = CultureInfo.GetCultureInfo("ru-RU");

    private readonly IApiClient _api;
    private readonly INavigationService _navigation;
    private readonly IDialogService _dialogs;
    private readonly SessionService _session;
    private bool _typesLoaded;
    private List<ScheduleEntry> _calendarEntries = [];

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
        MaintenanceTypeFilters = [new(null, "Все виды ТО")];
        SortFilters =
        [
            new("plannedDate:asc", "Дата ↑"),
            new("plannedDate:desc", "Дата ↓"),
            new("equipmentName:asc", "Оборудование А–Я"),
            new("equipmentName:desc", "Оборудование Я–А"),
            new("status:asc", "Статус ↑"),
            new("status:desc", "Статус ↓"),
            new("maintenanceTypeName:asc", "Вид ТО ↑"),
            new("maintenanceTypeName:desc", "Вид ТО ↓")
        ];
        SelectedStatus = StatusFilters[0];
        SelectedMode = ModeFilters[0];
        SelectedMaintenanceType = MaintenanceTypeFilters[0];
        SelectedSort = SortFilters[0];
        CalendarMonth = new DateTimeOffset(new DateTime(DateTime.Today.Year, DateTime.Today.Month, 1));
        BuildCalendar();
    }

    public override string Title => "График технического обслуживания";

    public TimeSpan RefreshInterval => AutoRefreshInterval;

    public ObservableCollection<ScheduleEntry> Items { get; } = [];
    public ObservableCollection<CalendarDay> CalendarDays { get; } = [];
    public List<FilterOption> StatusFilters { get; }
    public List<FilterOption> ModeFilters { get; }
    public List<FilterOption> MaintenanceTypeFilters { get; private set; }
    public List<FilterOption> SortFilters { get; }
    public List<int> PageSizes { get; } = [25, 50, 100];

    [ObservableProperty]
    private string search = "";

    [ObservableProperty]
    private FilterOption? selectedStatus;

    [ObservableProperty]
    private FilterOption? selectedMode;

    [ObservableProperty]
    private FilterOption? selectedMaintenanceType;

    [ObservableProperty]
    private FilterOption? selectedSort;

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

    [ObservableProperty]
    private DateTimeOffset calendarMonth;

    [ObservableProperty]
    private bool isWeekView;

    [ObservableProperty]
    private DateOnly? selectedCalendarDate;

    public bool CanManage => _session.User?.Role is "admin" or "engineer" or "master";
    public bool HasNext => Page < TotalPages;
    public bool HasPrevious => Page > 1;
    public string PageLabel => $"{Page} / {TotalPages}";
    public string TotalLabel => $"Всего: {Total}";
    public string CalendarToggleLabel => IsWeekView ? "Месяц" : "Неделя";
    public string CalendarTitle
    {
        get
        {
            if (IsWeekView)
            {
                var start = WeekStart(SelectedCalendarDate is { } selected
                    ? selected.ToDateTime(TimeOnly.MinValue)
                    : DateTime.Today);
                return $"{start:dd.MM} — {start.AddDays(6):dd.MM.yyyy}";
            }

            var text = CalendarMonth.ToString("MMMM yyyy", Russian);
            return text.Length == 0 ? text : char.ToUpper(text[0], Russian) + text[1..];
        }
    }

    partial void OnIsWeekViewChanged(bool value)
    {
        OnPropertyChanged(nameof(CalendarToggleLabel));
        OnPropertyChanged(nameof(CalendarTitle));
        BuildCalendar();
    }

    partial void OnCalendarMonthChanged(DateTimeOffset value) => OnPropertyChanged(nameof(CalendarTitle));

    partial void OnSelectedCalendarDateChanged(DateOnly? value) => OnPropertyChanged(nameof(CalendarTitle));

    partial void OnSelectedSortChanged(FilterOption? value)
    {
        // Значение применяется по кнопке «Найти» и при смене страницы.
    }

    public override async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        if (IsBusy)
            return;
        IsBusy = true;
        ClearMessages();
        try
        {
            await LoadCoreAsync(cancellationToken);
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

    public async Task AutoRefreshAsync(CancellationToken cancellationToken = default)
    {
        if (IsBusy)
            return;
        try
        {
            await LoadCoreAsync(cancellationToken);
        }
        catch (ApiException ex)
        {
            DesktopLog.Warn("Не удалось обновить график ТО", ex);
        }
    }

    private async Task LoadCoreAsync(CancellationToken cancellationToken)
    {
        await EnsureTypesAsync(cancellationToken);
        // Календарь загружается первым: последним запросом остаётся запрос списка,
        // поэтому сортировка и фильтры страницы не теряются в диагностике.
        await LoadCalendarEntriesAsync(cancellationToken);
        var (sortBy, sortDir) = ParseSort();

        PagedResult<ScheduleEntry> result;
        if (SelectedMode?.Value == "upcoming")
        {
            var items = await _api.GetScheduleUpcomingAsync(7, cancellationToken);
            var filtered = Filter(items).ToList();
            result = new PagedResult<ScheduleEntry>(SortLocal(filtered, sortBy, sortDir), filtered.Count, 1, Math.Max(1, filtered.Count));
        }
        else if (SelectedMode?.Value == "overdue")
        {
            var items = await _api.GetScheduleOverdueAsync(cancellationToken);
            var filtered = Filter(items).ToList();
            result = new PagedResult<ScheduleEntry>(SortLocal(filtered, sortBy, sortDir), filtered.Count, 1, Math.Max(1, filtered.Count));
        }
        else
        {
            result = await _api.GetScheduleAsync(new ScheduleQuery
            {
                Page = Page,
                PageSize = PageSize,
                Search = string.IsNullOrWhiteSpace(Search) ? null : Search.Trim(),
                Status = SelectedStatus?.Value,
                MaintenanceTypeId = SelectedMaintenanceType?.Value,
                From = FromDate is null ? null : DateOnly.FromDateTime(FromDate.Value.LocalDateTime),
                To = ToDate is null ? null : DateOnly.FromDateTime(ToDate.Value.LocalDateTime),
                SortBy = sortBy,
                SortDir = sortDir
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
        BuildCalendar();
    }

    /// <summary>
    /// Календарь показывает весь месяц/неделю, а не только текущую страницу списка,
    /// поэтому для отметок загружается отдельный срез без постраничного ограничения.
    /// </summary>
    private async Task LoadCalendarEntriesAsync(CancellationToken cancellationToken)
    {
        var count = IsWeekView ? 7 : 42;
        DateTime start;
        if (IsWeekView)
        {
            var anchor = SelectedCalendarDate is { } selected
                ? selected.ToDateTime(TimeOnly.MinValue)
                : CalendarMonth.LocalDateTime.Date;
            start = WeekStart(anchor);
        }
        else
        {
            start = WeekStart(new DateTime(CalendarMonth.Year, CalendarMonth.Month, 1));
        }

        try
        {
            var result = await _api.GetScheduleAsync(new ScheduleQuery
            {
                Page = 1,
                PageSize = 200,
                Search = string.IsNullOrWhiteSpace(Search) ? null : Search.Trim(),
                Status = SelectedStatus?.Value,
                MaintenanceTypeId = SelectedMaintenanceType?.Value,
                From = DateOnly.FromDateTime(start),
                To = DateOnly.FromDateTime(start.AddDays(count - 1))
            }, cancellationToken);
            _calendarEntries = result.Items.ToList();
        }
        catch (ApiException ex)
        {
            DesktopLog.Warn("Не удалось загрузить календарь ТО", ex);
            _calendarEntries = Items.ToList();
        }
    }

    private async Task ReloadCalendarAsync()
    {
        try
        {
            await LoadCalendarEntriesAsync(CancellationToken.None);
            BuildCalendar();
        }
        catch (Exception ex)
        {
            DesktopLog.Warn("Не удалось перестроить календарь ТО", ex);
        }
    }

    private async Task EnsureTypesAsync(CancellationToken cancellationToken)
    {
        if (_typesLoaded)
            return;
        try
        {
            var types = await _api.GetMaintenanceTypesAsync(true, cancellationToken);
            MaintenanceTypeFilters = [new(null, "Все виды ТО"), .. types.Select(x => new FilterOption(x.Id, x.Display))];
            SelectedMaintenanceType = MaintenanceTypeFilters[0];
            OnPropertyChanged(nameof(MaintenanceTypeFilters));
            _typesLoaded = true;
        }
        catch (ApiException ex)
        {
            DesktopLog.Warn("Не удалось загрузить виды ТО", ex);
        }
    }

    private IEnumerable<ScheduleEntry> Filter(IEnumerable<ScheduleEntry> source)
    {
        var query = source;
        if (!string.IsNullOrWhiteSpace(Search))
        {
            var search = Search.Trim();
            query = query.Where(x =>
                x.EquipmentLabel.Contains(search, StringComparison.OrdinalIgnoreCase) ||
                (x.MaintenanceTypeName?.Contains(search, StringComparison.OrdinalIgnoreCase) ?? false));
        }
        if (SelectedStatus?.Value is { } status)
            query = query.Where(x => x.Status == status);
        if (SelectedMaintenanceType?.Value is { } type)
            query = query.Where(x => x.MaintenanceTypeId == type);
        return query;
    }

    private static List<ScheduleEntry> SortLocal(IEnumerable<ScheduleEntry> source, string sortBy, string sortDir)
    {
        var desc = sortDir == "desc";
        Func<ScheduleEntry, object?> key = sortBy switch
        {
            "equipmentName" => x => x.EquipmentName,
            "status" => x => x.Status,
            "maintenanceTypeName" => x => x.MaintenanceTypeName,
            _ => x => x.PlannedDate
        };
        return (desc ? source.OrderByDescending(key) : source.OrderBy(key)).ToList();
    }

    private (string SortBy, string SortDir) ParseSort()
    {
        var value = SelectedSort?.Value ?? "plannedDate:asc";
        var parts = value.Split(':', 2);
        return (parts[0], parts.Length > 1 ? parts[1] : "asc");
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
        SelectedMaintenanceType = MaintenanceTypeFilters[0];
        SelectedSort = SortFilters[0];
        FromDate = null;
        ToDate = null;
        SelectedCalendarDate = null;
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
        var current = SelectedSort?.Value ?? "plannedDate:asc";
        var sameField = current.StartsWith(field + ":", StringComparison.Ordinal);
        var direction = sameField && current.EndsWith(":asc", StringComparison.Ordinal) ? "desc" : "asc";
        SelectedSort = SortFilters.FirstOrDefault(x => x.Value == $"{field}:{direction}") ?? SelectedSort;
        Page = 1;
        await LoadAsync();
    }

    [RelayCommand]
    private async Task OpenCalendarDayAsync(CalendarDay? day)
    {
        if (day is null)
            return;
        SelectedCalendarDate = day.Date;
        var date = day.Date.ToDateTime(TimeOnly.MinValue);
        FromDate = new DateTimeOffset(date);
        ToDate = new DateTimeOffset(date);
        Page = 1;
        BuildCalendar();
        await LoadAsync();
    }

    [RelayCommand]
    private async Task PreviousCalendarAsync()
    {
        CalendarMonth = IsWeekView ? CalendarMonth.AddDays(-7) : CalendarMonth.AddMonths(-1);
        await ReloadCalendarAsync();
    }

    [RelayCommand]
    private async Task NextCalendarAsync()
    {
        CalendarMonth = IsWeekView ? CalendarMonth.AddDays(7) : CalendarMonth.AddMonths(1);
        await ReloadCalendarAsync();
    }

    [RelayCommand]
    private async Task ShowTodayAsync()
    {
        var today = DateTime.Today;
        CalendarMonth = new DateTimeOffset(new DateTime(today.Year, today.Month, 1));
        SelectedCalendarDate = DateOnly.FromDateTime(today);
        await ReloadCalendarAsync();
    }

    [RelayCommand]
    private async Task ToggleCalendarViewAsync()
    {
        IsWeekView = !IsWeekView;
        await ReloadCalendarAsync();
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
            }, "Запланировать", new FormDraftOptions("schedule-create", "Новая запись графика"));
        if (ok)
        {
            await LoadAsync();
            StatusMessage = "Запись добавлена в график";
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
            }, "Сохранить", new FormDraftOptions($"schedule-edit-{entry.Id}", "Редактирование графика"));
        if (ok)
        {
            await LoadAsync();
            StatusMessage = "Запись графика сохранена";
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
            await LoadAsync();
            StatusMessage = $"Создана заявка {order.Number}";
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
        if (!await _dialogs.ConfirmAsync("Удаление записи", $"Удалить запись «{entry.Title}»?"))
            return;
        try
        {
            await _api.DeleteScheduleAsync(entry.Id);
            await LoadAsync();
            StatusMessage = "Запись графика удалена";
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.StatusCode == 409
                ? "Запись нельзя удалить, так как по ней уже создана заявка"
                : ex.UserMessage;
        }
    }

    private void BuildCalendar()
    {
        CalendarDays.Clear();
        var today = DateOnly.FromDateTime(DateTime.Today);
        DateTime start;
        var count = IsWeekView ? 7 : 42;

        if (IsWeekView)
        {
            var anchor = SelectedCalendarDate is { } selected
                ? selected.ToDateTime(TimeOnly.MinValue)
                : CalendarMonth.LocalDateTime.Date;
            start = WeekStart(anchor);
        }
        else
        {
            var first = new DateTime(CalendarMonth.Year, CalendarMonth.Month, 1);
            start = WeekStart(first);
        }

        for (var i = 0; i < count; i++)
        {
            var date = DateOnly.FromDateTime(start.AddDays(i));
            var entries = _calendarEntries.Where(x => x.PlannedDate == date).ToList();
            CalendarDays.Add(new CalendarDay(
                date,
                date.Day.ToString(CultureInfo.InvariantCulture),
                entries.Count,
                IsWeekView || date.Month == CalendarMonth.Month,
                date == today,
                SelectedCalendarDate == date,
                entries.Any(x => x.IsOverdueOn(today)),
                entries.Any(x => x.IsSoonOn(today))));
        }

        OnPropertyChanged(nameof(CalendarTitle));
    }

    private static DateTime WeekStart(DateTime date) =>
        date.Date.AddDays(-(((int)date.DayOfWeek + 6) % 7));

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
