using System.Collections.ObjectModel;
using Avalonia.Media.Imaging;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class WorkOrderDetailViewModel : PageViewModel, IParameterizedPage
{
    private readonly IApiClient _api;
    private readonly IDialogService _dialogs;
    private readonly INavigationService _navigation;
    private readonly SessionService _session;

    public WorkOrderDetailViewModel(IApiClient api, IDialogService dialogs, INavigationService navigation, SessionService session)
    {
        _api = api;
        _dialogs = dialogs;
        _navigation = navigation;
        _session = session;
    }

    public override string Title => Detail is null ? "Заявка" : $"Заявка {Detail.WorkOrder.Number}";

    public string? Parameter { get; set; }

    [ObservableProperty]
    private WorkOrderDetail? detail;

    [ObservableProperty]
    private Bitmap? selectedPhoto;

    [ObservableProperty]
    private string? selectedPhotoLabel;

    [ObservableProperty]
    private bool hasPhotos;

    [ObservableProperty]
    private bool hasSelectedPhoto;

    public ObservableCollection<WorkOrderTimeline> Timeline { get; } = [];
    public ObservableCollection<MaterialUsage> Materials { get; } = [];
    public ObservableCollection<WorkOrderPhoto> Photos { get; } = [];

    private string Role => _session.User?.Role ?? "";
    private WorkOrder? Order => Detail?.WorkOrder;
    private string Status => Order?.Status ?? "";

    public string Number => Order?.Number ?? "—";
    public string StatusLabel => Order?.StatusLabel ?? "";
    public string PriorityLabel => Order?.PriorityLabel ?? "";
    public string TypeLabel => Order?.TypeLabel ?? "";
    public string Description => Order?.Description ?? "";
    public string ReasonText => Order?.Reason ?? "";
    public bool HasReason => !string.IsNullOrWhiteSpace(ReasonText);
    public string CompletionReport => Order?.CompletionReport ?? "";
    public bool HasCompletionReport => !string.IsNullOrWhiteSpace(CompletionReport);
    public string CancelReason => Order?.CancelReason ?? "";
    public bool HasCancelReason => !string.IsNullOrWhiteSpace(CancelReason);
    public string EquipmentLabel => Detail is null ? "—" : $"{Detail.Equipment.Name} · {Detail.Equipment.Model}";
    public string EquipmentInventory => Detail?.Equipment.InventoryNumber ?? "";
    public string BrigadeLabel => Detail?.Brigade is { } b ? $"{b.Code} · {b.Name}" : "Не назначена";
    public string CreatedByLabel => Detail?.CreatedBy is { } u ? $"{u.FullName} · {u.Position}" : "—";
    public string AcceptedByLabel => Status == "closed"
        ? Timeline.LastOrDefault(x => x.Status == "closed")?.ActorLabel ?? "Не указан"
        : "Ещё не принята";
    public string PlannedRange => Order?.PlannedRange ?? "—";
    public string ActualRange => Order?.ActualRange ?? "—";
    public string DowntimeLabel => $"{Order?.DowntimeHours ?? 0:0.###} ч";
    public bool IsOverdue => Order?.IsOverdue == true;
    public string CreatedLabel => Order?.CreatedAt.ToLocalTime().ToString("dd.MM.yyyy HH:mm") ?? "—";
    public string MaterialsTotal => $"{Materials.Sum(x => x.Total):0.##} ₽";

    public bool CanAssign => (Role is "admin" or "engineer" or "master") && (Status is "created" or "assigned");
    public bool CanStart => (Role is "admin" or "master" or "brigade_member") && Status == "assigned";
    public bool CanAwaitParts => (Role is "admin" or "master" or "brigade_member") && Status == "in_progress";
    public bool CanResume => (Role is "admin" or "master" or "brigade_member") && Status == "awaiting_parts";
    public bool CanAddMaterial => (Role is "admin" or "master" or "brigade_member") && Status == "in_progress";
    public bool CanComplete => (Role is "admin" or "master" or "brigade_member") && Status == "in_progress";
    public bool CanClose => (Role is "admin" or "master") && Status == "completed";
    public bool CanCancel => (Role is "admin" or "engineer" or "master") && (Status is "created" or "assigned");
    public bool CanEdit => (Role is "admin" or "engineer" or "master") && Status is not ("completed" or "closed" or "canceled");
    public bool CanDelete => (Role is "admin" or "engineer" or "master") && Status == "created";
    public bool HasActions => CanAssign || CanStart || CanAwaitParts || CanResume || CanAddMaterial ||
                              CanComplete || CanClose || CanCancel || CanEdit || CanDelete;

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
            ErrorMessage = "Не указана заявка";
            return;
        }
        var detail = await _api.GetWorkOrderDetailAsync(Parameter, cancellationToken);
        Detail = detail;
        Replace(Timeline, detail.Timeline);
        OnPropertyChanged(nameof(AcceptedByLabel));
        Replace(Materials, detail.Materials);
        OnPropertyChanged(nameof(MaterialsTotal));

        Photos.Clear();
        try
        {
            var photos = await _api.GetPhotosAsync(Parameter, cancellationToken);
            foreach (var photo in photos)
                Photos.Add(photo);
        }
        catch (ApiException ex) when (ex.StatusCode is 404 or 405)
        {
            // Сервер без модуля фото: карточка остаётся рабочей.
        }
        HasPhotos = Photos.Count > 0;
        SelectedPhoto = null;
        SelectedPhotoLabel = null;
        HasSelectedPhoto = false;
        OnPropertyChanged(nameof(Title));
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

    [RelayCommand]
    private async Task RefreshAsync() => await LoadAsync();

    [RelayCommand]
    private void Back() => _navigation.Navigate("work-orders");

    [RelayCommand]
    private void OpenEquipment()
    {
        if (Detail is not null)
            _navigation.Navigate("equipment-detail", Detail.Equipment.Id);
    }

    [RelayCommand]
    private async Task AssignAsync()
    {
        if (!CanAssign || Detail is null)
            return;
        List<Brigade> brigades;
        try
        {
            brigades = await _api.GetBrigadesAsync();
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            return;
        }
        var options = brigades.Where(x => x.IsActive).Select(x => new ChoiceOption(x.Id, $"{x.Code} · {x.Name}")).ToList();
        if (options.Count == 0)
        {
            await _dialogs.ShowMessageAsync("Назначение бригады", "Нет доступных активных бригад.");
            return;
        }
        var selected = options.FirstOrDefault(x => x.Value == Detail.WorkOrder.BrigadeId) ?? options[0];
        var ok = await _dialogs.ShowFormAsync("Назначить бригаду",
        [
            new()
            {
                Key = "brigadeId", Label = "Бригада", Kind = FieldKind.Choice, Required = true,
                Options = options, SelectedOption = selected
            }
        ], async values =>
        {
            var brigadeId = FormValues.Required(values, "brigadeId", "Бригада");
            await _api.AssignWorkOrderAsync(Detail.WorkOrder.Id, brigadeId);
            return null;
        }, "Назначить");
        if (ok)
            await ReloadAsync("Бригада назначена");
    }

    [RelayCommand]
    private async Task StartAsync()
    {
        if (!CanStart || Detail is null)
            return;
        if (!await _dialogs.ConfirmAsync("Начало работ", "Начать работы по заявке? Оборудование перейдёт в статус «В ремонте»."))
            return;
        await ExecuteAsync("Работы начаты", () => _api.StartWorkOrderAsync(Detail.WorkOrder.Id));
    }

    [RelayCommand]
    private async Task AwaitPartsAsync()
    {
        if (!CanAwaitParts || Detail is null)
            return;
        var ok = await _dialogs.ShowFormAsync("Ожидание материалов",
        [
            new()
            {
                Key = "reason", Label = "Что требуется", Kind = FieldKind.Multiline, Required = true,
                Placeholder = "Например: ожидается поставка подшипника"
            }
        ], async values =>
        {
            await _api.AwaitPartsAsync(Detail.WorkOrder.Id, FormValues.Required(values, "reason", "Причина"));
            return null;
        }, "Перевести в ожидание");
        if (ok)
            await ReloadAsync("Заявка переведена в ожидание материалов");
    }

    [RelayCommand]
    private async Task ResumeAsync()
    {
        if (!CanResume || Detail is null)
            return;
        if (!await _dialogs.ConfirmAsync("Продолжение работ", "Вернуть заявку в работу?"))
            return;
        await ExecuteAsync("Работы продолжены", () => _api.ResumeWorkOrderAsync(Detail.WorkOrder.Id));
    }

    [RelayCommand]
    private async Task AddMaterialAsync()
    {
        if (!CanAddMaterial || Detail is null)
            return;
        List<Material> materials;
        try
        {
            materials = await _api.GetMaterialsAsync(new MaterialQuery());
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            return;
        }
        var options = materials.Where(x => x.IsActive && x.Quantity > 0)
            .Select(x => new ChoiceOption(x.Id, $"{x.Name} · остаток {x.StockLabel}")).ToList();
        if (options.Count == 0)
        {
            await _dialogs.ShowMessageAsync("Списание материала", "Нет доступных материалов с остатком.");
            return;
        }
        var ok = await _dialogs.ShowFormAsync("Списать материал",
        [
            new() { Key = "materialId", Label = "Материал", Kind = FieldKind.Choice, Required = true, Options = options, SelectedOption = options[0] },
            new() { Key = "quantity", Label = "Количество", Kind = FieldKind.Number, Required = true, Placeholder = "1" },
            new() { Key = "comment", Label = "Комментарий", Kind = FieldKind.Text, Placeholder = "Необязательно" }
        ], async values =>
        {
            await _api.AddMaterialUsageAsync(Detail.WorkOrder.Id, new UsageInput(
                FormValues.Required(values, "materialId", "Материал"),
                FormValues.RequiredDecimal(values, "quantity", "Количество"),
                FormValues.Text(values, "comment")));
            return null;
        }, "Списать");
        if (ok)
            await ReloadAsync("Материал списан");
    }

    [RelayCommand]
    private async Task CompleteAsync()
    {
        if (!CanComplete || Detail is null)
            return;
        List<Material> materials;
        try
        {
            materials = await _api.GetMaterialsAsync(new MaterialQuery());
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            return;
        }
        var input = await _dialogs.ShowCompleteAsync(Detail, materials);
        if (input is null)
            return;
        await ExecuteAsync("Работы завершены. Заявка ожидает приёмки",
            () => _api.CompleteWorkOrderAsync(Detail.WorkOrder.Id, input));
    }

    [RelayCommand]
    private async Task CloseAsync()
    {
        if (!CanClose || Detail is null)
            return;
        if (!await _dialogs.ConfirmAsync("Приёмка и закрытие",
                "Подтвердить приёмку выполненных работ? Заявка будет закрыта, оборудование вернётся в работу."))
            return;
        await ExecuteAsync("Заявка закрыта", () => _api.CloseWorkOrderAsync(Detail.WorkOrder.Id));
    }

    [RelayCommand]
    private async Task CancelAsync()
    {
        if (!CanCancel || Detail is null)
            return;
        var ok = await _dialogs.ShowFormAsync("Отмена заявки",
        [
            new()
            {
                Key = "reason", Label = "Причина отмены", Kind = FieldKind.Multiline,
                Value = "Отмена пользователем"
            }
        ], async values =>
        {
            await _api.CancelWorkOrderAsync(Detail.WorkOrder.Id,
                FormValues.Text(values, "reason") ?? "Отмена пользователем");
            return null;
        }, "Отменить заявку");
        if (ok)
            await ReloadAsync("Заявка отменена");
    }

    [RelayCommand]
    private async Task EditAsync()
    {
        if (!CanEdit || Detail is null)
            return;
        List<Brigade> brigades;
        try
        {
            brigades = await _api.GetBrigadesAsync();
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            return;
        }
        var order = Detail.WorkOrder;
        var brigadeOptions = brigades.Where(x => x.IsActive).Select(x => new ChoiceOption(x.Id, $"{x.Code} · {x.Name}")).ToList();
        var selectedBrigade = brigadeOptions.FirstOrDefault(x => x.Value == order.BrigadeId);
        var ok = await _dialogs.ShowFormAsync("Редактирование заявки",
        [
            new() { Key = "description", Label = "Описание", Kind = FieldKind.Multiline, Required = true, Value = order.Description },
            new() { Key = "reason", Label = "Причина", Kind = FieldKind.Multiline, Value = order.Reason },
            new()
            {
                Key = "type", Label = "Тип", Kind = FieldKind.Choice, Required = true,
                Options = [new("planned", "Плановая"), new("current", "Текущая"), new("emergency", "Аварийная")],
                SelectedOption = new(order.Type, Labels.OrderType(order.Type))
            },
            new()
            {
                Key = "priority", Label = "Приоритет", Kind = FieldKind.Choice, Required = true,
                Options = [new("low", "Низкий"), new("medium", "Средний"), new("high", "Высокий"), new("critical", "Критический")],
                SelectedOption = new(order.Priority, Labels.Priority(order.Priority))
            },
            new()
            {
                Key = "brigadeId", Label = "Бригада", Kind = FieldKind.Choice,
                Options = brigadeOptions, SelectedOption = selectedBrigade
            },
            new()
            {
                Key = "plannedStart", Label = "Плановое начало", Value = FormValues.FormatInstant(order.PlannedStart),
                Placeholder = "ДД.ММ.ГГГГ ЧЧ:ММ"
            },
            new()
            {
                Key = "plannedEnd", Label = "Плановое окончание", Value = FormValues.FormatInstant(order.PlannedEnd),
                Placeholder = "ДД.ММ.ГГГГ ЧЧ:ММ"
            }
        ], async values =>
        {
            var type = FormValues.Required(values, "type", "Тип");
            var reason = FormValues.Text(values, "reason");
            if (type == "emergency" && string.IsNullOrWhiteSpace(reason))
                throw new FormatException("Для аварийной заявки укажите причину");
            var start = FormValues.OptionalInstant(values, "plannedStart", "Плановое начало");
            var end = FormValues.OptionalInstant(values, "plannedEnd", "Плановое окончание");
            if (start is not null && end is not null && end <= start)
                throw new FormatException("Плановое окончание должно быть позже начала");
            await _api.UpdateWorkOrderAsync(order.Id, new WorkOrderUpdate
            {
                Description = FormValues.Required(values, "description", "Описание"),
                Reason = reason,
                Type = type,
                Priority = FormValues.Required(values, "priority", "Приоритет"),
                BrigadeId = FormValues.Text(values, "brigadeId"),
                PlannedStart = start,
                PlannedEnd = end
            });
            return null;
        }, "Сохранить");
        if (ok)
            await ReloadAsync("Заявка сохранена");
    }

    [RelayCommand]
    private async Task DeleteAsync()
    {
        if (!CanDelete || Detail is null)
            return;
        if (!await _dialogs.ConfirmAsync("Удаление заявки", "Удалить созданную заявку? Действие необратимо."))
            return;
        try
        {
            await _api.DeleteWorkOrderAsync(Detail.WorkOrder.Id);
            _navigation.Navigate("work-orders");
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
        }
    }

    [RelayCommand]
    private async Task OpenPhotoAsync(WorkOrderPhoto? photo)
    {
        if (photo is null || Detail is null)
            return;
        try
        {
            var bytes = await _api.DownloadPhotoAsync(Detail.WorkOrder.Id, photo.Id);
            SelectedPhoto = new Bitmap(new MemoryStream(bytes));
            SelectedPhotoLabel = $"{photo.KindLabel} · {photo.FileName}";
            HasSelectedPhoto = true;
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
        }
    }

    private async Task ExecuteAsync(string success, Func<Task> action)
    {
        if (IsBusy)
            return;
        IsBusy = true;
        ClearMessages();
        try
        {
            await action();
            await LoadCoreAsync();
            StatusMessage = success;
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.StatusCode == 409
                ? $"{ex.UserMessage}. Обновите карточку и повторите действие."
                : ex.UserMessage;
            if (ex.StatusCode == 409)
                await LoadCoreAsync();
        }
        catch (FormatException ex)
        {
            ErrorMessage = ex.Message;
        }
        finally
        {
            IsBusy = false;
        }
    }

    partial void OnDetailChanged(WorkOrderDetail? value)
    {
        OnPropertyChanged(string.Empty);
    }

    partial void OnHasPhotosChanged(bool value) => OnPropertyChanged(nameof(HasPhotos));

    private static void Replace<T>(ObservableCollection<T> target, IEnumerable<T> values)
    {
        target.Clear();
        foreach (var item in values)
            target.Add(item);
    }
}
