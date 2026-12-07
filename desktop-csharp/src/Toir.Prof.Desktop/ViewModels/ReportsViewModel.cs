using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class ReportsViewModel : PageViewModel
{
    private readonly IApiClient _api;
    private readonly IFilePickerService _files;
    private readonly SessionService _session;

    public ReportsViewModel(IApiClient api, IFilePickerService files, SessionService session)
    {
        _api = api;
        _files = files;
        _session = session;
        Types =
        [
            new("requests", "Заявки"),
            new("downtime", "Простои"),
            new("materials", "Материалы"),
            new("schedule", "График ТО"),
            new("brigades", "Бригады"),
            new("equipment", "Карточка оборудования"),
            new("work_order", "Карточка заявки"),
            new("workshop", "Сводный отчёт по цеху")
        ];
        Formats =
        [
            new("pdf", "PDF"),
            new("xlsx", "Excel (XLSX)"),
            new("csv", "CSV")
        ];
        SelectedType = Types[0];
        SelectedFormat = Formats[0];
        FromDate = DateTimeOffset.Now.AddMonths(-1);
        ToDate = DateTimeOffset.Now;
    }

    public override string Title => "Отчёты";

    public List<FilterOption> Types { get; }
    public List<FilterOption> Formats { get; }
    public ObservableCollection<Workshop> Workshops { get; } = [];

    [ObservableProperty]
    private FilterOption? selectedType;

    [ObservableProperty]
    private FilterOption? selectedFormat;

    [ObservableProperty]
    private Workshop? selectedWorkshop;

    [ObservableProperty]
    private string entityId = "";

    [ObservableProperty]
    private DateTimeOffset? fromDate;

    [ObservableProperty]
    private DateTimeOffset? toDate;

    [ObservableProperty]
    private string lastFile = "";

    [ObservableProperty]
    private string lastSize = "";

    public bool NeedsEntity => SelectedType?.Value is "equipment" or "work_order";
    public bool NeedsWorkshop => SelectedType?.Value is "workshop";
    public bool HasLastFile => !string.IsNullOrWhiteSpace(LastFile);
    public string RoleHint => _session.User?.RoleLabel ?? "";

    partial void OnSelectedTypeChanged(FilterOption? value)
    {
        OnPropertyChanged(nameof(NeedsEntity));
        OnPropertyChanged(nameof(NeedsWorkshop));
    }

    partial void OnLastFileChanged(string value) => OnPropertyChanged(nameof(HasLastFile));

    public override async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        ClearMessages();
        try
        {
            var workshops = await _api.GetWorkshopsAsync(cancellationToken);
            Workshops.Clear();
            foreach (var workshop in workshops)
                Workshops.Add(workshop);
            SelectedWorkshop ??= Workshops.FirstOrDefault();
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
        }
    }

    [RelayCommand]
    private async Task GenerateAsync()
    {
        if (IsBusy)
            return;
        ClearMessages();
        LastFile = "";
        LastSize = "";

        if (NeedsEntity && string.IsNullOrWhiteSpace(EntityId))
        {
            ErrorMessage = "Укажите ID объекта для карточки";
            return;
        }
        if (FromDate is not null && ToDate is not null && ToDate < FromDate)
        {
            ErrorMessage = "Конец периода должен быть позже начала";
            return;
        }

        IsBusy = true;
        try
        {
            var type = SelectedType?.Value ?? "requests";
            var format = SelectedFormat?.Value ?? "pdf";
            var result = await _api.CreateExportAsync(new ExportRequest
            {
                Type = type,
                Format = format,
                From = FromDate is null ? null : DateOnly.FromDateTime(FromDate.Value.LocalDateTime),
                To = ToDate is null ? null : DateOnly.FromDateTime(ToDate.Value.LocalDateTime),
                WorkshopId = SelectedWorkshop?.Id,
                EntityId = NeedsEntity ? EntityId.Trim() : null
            });
            var bytes = await _api.DownloadExportAsync(result.Url);
            var saved = await _files.SaveFileAsync(bytes, result.Filename, result.MimeType);
            LastFile = result.Filename;
            LastSize = FormatSize(bytes.Length);
            StatusMessage = saved
                ? $"Отчёт сформирован и сохранён: {result.Filename}"
                : "Отчёт сформирован, сохранение отменено";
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

    private static string FormatSize(long bytes) => bytes switch
    {
        >= 1024 * 1024 => $"{bytes / 1024d / 1024d:0.##} МБ",
        >= 1024 => $"{bytes / 1024d:0.#} КБ",
        _ => $"{bytes} Б"
    };
}
