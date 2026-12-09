using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class EquipmentDetailViewModel : PageViewModel, IParameterizedPage, ITabbedPage
{
    private readonly IApiClient _api;
    private readonly IDialogService _dialogs;
    private readonly IFilePickerService _files;
    private readonly INavigationService _navigation;
    private readonly SessionService _session;
    private string? _tab;

    public EquipmentDetailViewModel(
        IApiClient api,
        IDialogService dialogs,
        IFilePickerService files,
        INavigationService navigation,
        SessionService session)
    {
        _api = api;
        _dialogs = dialogs;
        _files = files;
        _navigation = navigation;
        _session = session;
    }

    public override string Title => Detail is null ? "Оборудование" : Detail.Equipment.Name;

    public string? Parameter { get; set; }

    public string? Tab
    {
        get => _tab;
        set
        {
            _tab = value;
            SelectedTabIndex = value switch
            {
                "orders" => 1,
                "schedule" or "history" => 2,
                _ => 0
            };
        }
    }

    [ObservableProperty]
    private int selectedTabIndex;

    [ObservableProperty]
    private EquipmentDetail? detail;

    [ObservableProperty]
    private EquipmentDocument? selectedDocument;

    [ObservableProperty]
    private bool hasSelectedDocument;

    [ObservableProperty]
    private bool hasDocuments;

    [ObservableProperty]
    private bool hasWorkOrders;

    [ObservableProperty]
    private bool hasSchedule;

    public ObservableCollection<EquipmentDocument> Documents { get; } = [];
    public ObservableCollection<WorkOrder> WorkOrders { get; } = [];
    public ObservableCollection<ScheduleEntry> Schedule { get; } = [];

    private Equipment? Item => Detail?.Equipment;

    public string StatusLabel => Item?.StatusLabel ?? "";
    public string Status => Item?.Status ?? "";
    public string InventoryNumber => Item?.InventoryNumber ?? "—";
    public string Model => Item?.Model ?? "—";
    public string FactoryNumber => Item?.FactoryNumber ?? "—";
    public string Manufacturer => Item?.Manufacturer ?? "—";
    public string Location => Item?.Location ?? "—";
    public string WorkshopLabel => Detail?.Workshop is { } w ? $"{w.ShortName ?? w.Id} · {w.Name}" : "—";
    public string CommissioningDate => Item?.CommissioningDate.ToString("dd.MM.yyyy") ?? "—";
    public string StartDate => Item?.StartDate.ToString("dd.MM.yyyy") ?? "—";
    public string WarrantyUntil => Item?.WarrantyUntil?.ToString("dd.MM.yyyy") ?? "—";
    public string PassportUrl => Item?.PassportUrl ?? "—";
    public bool HasPassport => !string.IsNullOrWhiteSpace(Item?.PassportUrl);
    public string DowntimeLabel => $"{Detail?.TotalDowntimeHours ?? 0:0.###} ч";
    public string HistoryLabel => Detail is null ? "" : $"Записей: {Detail.History.Count}";
    public string DocumentBody => SelectedDocument?.Body ?? "";

    public bool CanManage => _session.User?.Role is "admin" or "engineer";
    public bool CanAddDocument => _session.User?.Role is "admin" or "engineer" or "master";
    public bool CanCreateOrder => Detail is not null && _session.User?.CanCreateOrders == true;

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
        }
        finally
        {
            IsBusy = false;
        }
    }

    private async Task LoadCoreAsync(CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(Parameter))
        {
            ErrorMessage = "Не указано оборудование";
            return;
        }
        var detail = await _api.GetEquipmentDetailAsync(Parameter, cancellationToken);
        Detail = detail;
        WorkOrders.Clear();
        foreach (var order in detail.WorkOrders)
            WorkOrders.Add(order);
        Schedule.Clear();
        foreach (var entry in detail.Schedule)
            Schedule.Add(entry);
        HasWorkOrders = WorkOrders.Count > 0;
        HasSchedule = Schedule.Count > 0;
        await LoadDocumentsAsync(cancellationToken);
        OnPropertyChanged(nameof(Title));
        OnPropertyChanged(nameof(CanCreateOrder));
    }

    private async Task LoadDocumentsAsync(CancellationToken cancellationToken = default)
    {
        Documents.Clear();
        try
        {
            var documents = await _api.GetEquipmentDocumentsAsync(Parameter!, cancellationToken);
            foreach (var document in documents)
                Documents.Add(document);
        }
        catch (ApiException ex) when (ex.StatusCode is 404 or 405)
        {
            // Документы ещё не поддерживаются сервером — паспорт остаётся доступным через ссылку.
        }
        HasDocuments = Documents.Count > 0;
        SelectedDocument = Documents.FirstOrDefault();
        HasSelectedDocument = SelectedDocument is not null;
    }

    [RelayCommand]
    private async Task RefreshAsync() => await LoadAsync();

    [RelayCommand]
    private void Back() => _navigation.Navigate("equipment");

    [RelayCommand]
    private void OpenDocument(EquipmentDocument? document)
    {
        SelectedDocument = document;
        HasSelectedDocument = document is not null;
    }

    [RelayCommand]
    private void OpenOrder(WorkOrder? order)
    {
        if (order is not null)
            _navigation.Navigate("work-order", order.Id);
    }

    [RelayCommand]
    private void OpenSchedule() => _navigation.Navigate("schedule");

    [RelayCommand]
    private async Task EditAsync()
    {
        if (!CanManage || Detail is null)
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
            EquipmentForms.Build(workshops, Detail.Equipment),
            async values =>
            {
                await _api.UpdateEquipmentAsync(Detail.Equipment.Id, EquipmentForms.ToInput(values));
                return null;
            }, "Сохранить", new FormDraftOptions($"equipment-{Detail.Equipment.Id}", Detail.Equipment.Title));
        if (ok)
            await ReloadAsync("Оборудование сохранено");
    }

    [RelayCommand]
    private async Task CreateOrderAsync()
    {
        if (!CanCreateOrder || Detail is null)
            return;

        string? createdId = null;
        var equipment = Detail.Equipment;
        var fields = new List<FormField>
        {
            new()
            {
                Key = "equipment", Label = "Оборудование", IsReadOnly = true,
                Value = $"{equipment.Name} · {equipment.InventoryNumber}"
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
            new() { Key = "description", Label = "Описание", Kind = FieldKind.Multiline, Required = true },
            new() { Key = "reason", Label = "Причина", Kind = FieldKind.Multiline, Help = "Обязательна для аварийной заявки" }
        };

        var ok = await _dialogs.ShowFormAsync("Новая заявка",
            fields,
            async values =>
            {
                var type = FormValues.Required(values, "type", "Тип заявки");
                var reason = FormValues.Text(values, "reason");
                if (type == "emergency" && string.IsNullOrWhiteSpace(reason))
                    throw new FormatException("Для аварийной заявки укажите причину");
                var order = await _api.CreateWorkOrderAsync(new WorkOrderInput
                {
                    EquipmentId = equipment.Id,
                    Type = type,
                    Priority = FormValues.Required(values, "priority", "Приоритет"),
                    Description = FormValues.Required(values, "description", "Описание"),
                    Reason = reason
                });
                createdId = order.Id;
                return null;
            }, "Создать заявку", new FormDraftOptions($"work-order-equipment-{equipment.Id}", "Новая заявка"));

        if (ok && createdId is not null)
        {
            StatusMessage = "Заявка создана";
            _navigation.Navigate("work-order", createdId);
        }
    }

    [RelayCommand]
    private void ShowMainTab() => SelectedTabIndex = 0;

    [RelayCommand]
    private void ShowOrdersTab() => SelectedTabIndex = 1;

    [RelayCommand]
    private void ShowHistoryTab() => SelectedTabIndex = 2;

    [RelayCommand]
    private async Task AddDocumentAsync()
    {
        if (!CanAddDocument || Detail is null)
            return;
        var ok = await _dialogs.ShowFormAsync("Новый документ",
        [
            new() { Key = "title", Label = "Название", Required = true, Placeholder = "Например: Регламент обслуживания" },
            new() { Key = "body", Label = "Содержание", Kind = FieldKind.Multiline, Required = true }
        ], async values =>
        {
            await _api.CreateEquipmentDocumentAsync(Detail.Equipment.Id, new DocumentInput(
                FormValues.Required(values, "title", "Название"),
                FormValues.Required(values, "body", "Содержание")));
            return null;
        }, "Добавить");
        if (ok)
            await ReloadAsync("Документ добавлен");
    }

    [RelayCommand]
    private async Task ExportAsync(string? format)
    {
        if (Detail is null || format is null)
            return;
        ClearMessages();
        IsBusy = true;
        try
        {
            var result = await _api.CreateExportAsync(new ExportRequest
            {
                Type = "equipment",
                Format = format,
                EntityId = Detail.Equipment.Id
            });
            var bytes = await _api.DownloadExportAsync(result.Url);
            var saved = await _files.SaveFileAsync(bytes, result.Filename, result.MimeType);
            StatusMessage = saved ? $"Отчёт сохранён: {result.Filename}" : "Сохранение отменено";
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
        }
        finally
        {
            IsBusy = false;
        }
    }

    private async Task ReloadAsync(string message)
    {
        IsBusy = true;
        try
        {
            await LoadCoreAsync();
            StatusMessage = message;
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
        }
        finally
        {
            IsBusy = false;
        }
    }

    partial void OnDetailChanged(EquipmentDetail? value) => OnPropertyChanged(string.Empty);

    partial void OnSelectedDocumentChanged(EquipmentDocument? value)
    {
        HasSelectedDocument = value is not null;
        OnPropertyChanged(nameof(DocumentBody));
    }
}
