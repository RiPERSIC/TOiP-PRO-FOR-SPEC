using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed record PreviewBar(string Label, double Value, double Height, string Color)
{
    public string ValueLabel => $"{Value:0.##}";
}

public sealed record PreviewCell(string Text, double Width);

public sealed record PreviewHeader(string Key, string Label, double Width, string SortMarker);

public sealed record PreviewDisplayRow(List<PreviewCell> Cells, string? GroupTitle)
{
    public bool IsGroup => GroupTitle is not null;

    public bool IsData => GroupTitle is null;
}

public sealed partial class ReportsViewModel : PageViewModel
{
    private static readonly string[] BarColors =
    [
        "#183B56", "#2E6F8E", "#C9A227", "#A85A00", "#176B4D", "#6B7280", "#B42318", "#4B5563"
    ];

    private readonly IApiClient _api;
    private readonly IFilePickerService _files;
    private readonly SessionService _session;
    private readonly AppSettings? _settings;
    private readonly IDialogService? _dialogs;
    private List<ReportPreviewRow> _previewRows = [];
    private string? _sortKey;
    private bool _sortDescending;

    public ReportsViewModel(
        IApiClient api,
        IFilePickerService files,
        SessionService session,
        AppSettings? settings = null,
        IDialogService? dialogs = null)
    {
        _api = api;
        _files = files;
        _session = session;
        _settings = settings;
        _dialogs = dialogs;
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
        LoadTemplates();
    }

    public override string Title => "Отчёты";

    public List<FilterOption> Types { get; }
    public List<FilterOption> Formats { get; }
    public ObservableCollection<Workshop> Workshops { get; } = [];
    public ObservableCollection<ReportTemplate> Templates { get; } = [];
    public ObservableCollection<PreviewBar> PreviewBars { get; } = [];
    public ObservableCollection<PreviewDisplayRow> PreviewDisplayRows { get; } = [];
    public ObservableCollection<PreviewHeader> PreviewHeaders { get; } = [];
    public ObservableCollection<ReportSummaryItem> PreviewSummary { get; } = [];
    public ObservableCollection<FilterOption> GroupOptions { get; private set; } = [];

    [ObservableProperty]
    private FilterOption? selectedType;

    [ObservableProperty]
    private FilterOption? selectedFormat;

    [ObservableProperty]
    private Workshop? selectedWorkshop;

    [ObservableProperty]
    private ReportTemplate? selectedTemplate;

    [ObservableProperty]
    private FilterOption? selectedGroup;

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

    [ObservableProperty]
    private string previewTitle = "";

    [ObservableProperty]
    private string previewMessage = "";

    [ObservableProperty]
    private bool hasPreview;

    [ObservableProperty]
    private bool previewUnavailable;

    [ObservableProperty]
    private bool previewEmpty;

    [ObservableProperty]
    private bool hasChart;

    [ObservableProperty]
    private bool hasSummary;

    public bool NeedsEntity => SelectedType?.Value is "equipment" or "work_order";
    public bool NeedsWorkshop => SelectedType?.Value is "workshop";
    public bool CanPreview => SelectedType?.Value is "requests" or "downtime" or "materials" or "schedule";
    public bool HasLastFile => !string.IsNullOrWhiteSpace(LastFile);
    public bool HasTemplates => Templates.Count > 0;
    public bool HasSelectedTemplate => SelectedTemplate is not null;
    public string RoleHint => _session.User?.RoleLabel ?? "";

    partial void OnSelectedTypeChanged(FilterOption? value)
    {
        OnPropertyChanged(nameof(NeedsEntity));
        OnPropertyChanged(nameof(NeedsWorkshop));
        OnPropertyChanged(nameof(CanPreview));
    }

    partial void OnLastFileChanged(string value) => OnPropertyChanged(nameof(HasLastFile));

    partial void OnSelectedTemplateChanged(ReportTemplate? value) => OnPropertyChanged(nameof(HasSelectedTemplate));

    partial void OnSelectedGroupChanged(FilterOption? value) => ApplyPreview();

    partial void OnHasChartChanged(bool value) => OnPropertyChanged(nameof(HasChart));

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

        if (!ValidateParameters())
            return;

        IsBusy = true;
        try
        {
            var type = SelectedType?.Value ?? "requests";
            var format = SelectedFormat?.Value ?? "pdf";
            var result = await _api.CreateExportAsync(new ExportRequest
            {
                Type = type,
                Format = format,
                From = ToDateOnly(FromDate),
                To = ToDateOnly(ToDate),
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

    [RelayCommand]
    private async Task PreviewAsync()
    {
        if (IsBusy)
            return;
        ClearMessages();
        HasPreview = false;
        PreviewUnavailable = false;
        PreviewEmpty = false;
        PreviewMessage = "";

        if (!ValidateParameters())
            return;

        IsBusy = true;
        try
        {
            var preview = await _api.PreviewReportAsync(new ReportPreviewRequest
            {
                Type = SelectedType?.Value ?? "requests",
                From = ToDateOnly(FromDate),
                To = ToDateOnly(ToDate),
                WorkshopId = SelectedWorkshop?.Id,
                EntityId = NeedsEntity ? EntityId.Trim() : null
            });
            ApplyPreviewData(preview);
        }
        catch (ApiException ex) when (ex.StatusCode is 404 or 405 or 501)
        {
            PreviewUnavailable = true;
            PreviewMessage = "Сервер не поддерживает предпросмотр отчётов. Доступен экспорт в PDF, XLSX и CSV.";
            DesktopLog.Warn("Предпросмотр отчётов недоступен на сервере", ex);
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
    private async Task SortPreviewAsync(string? key)
    {
        if (string.IsNullOrWhiteSpace(key))
            return;
        if (_sortKey == key)
            _sortDescending = !_sortDescending;
        else
        {
            _sortKey = key;
            _sortDescending = false;
        }
        ApplyPreview();
        await Task.CompletedTask;
    }

    [RelayCommand]
    private async Task SaveTemplateAsync()
    {
        if (IsBusy)
            return;
        ClearMessages();
        string? name = null;

        if (_dialogs is not null)
        {
            var ok = await _dialogs.ShowFormAsync("Сохранить шаблон",
            [
                new()
                {
                    Key = "name", Label = "Название шаблона", Required = true,
                    Value = $"{SelectedType?.Label ?? "Отчёт"} · {DateTime.Today:dd.MM.yyyy}",
                    Placeholder = "Например: Простои за месяц"
                }
            ], values =>
            {
                name = FormValues.Required(values, "name", "Название шаблона");
                return Task.FromResult<string?>(null);
            }, "Сохранить");
            if (!ok)
                return;
        }

        name ??= $"{SelectedType?.Label ?? "Отчёт"} · {DateTime.Today:dd.MM.yyyy}";
        var template = new ReportTemplate(
            Guid.NewGuid().ToString("N"),
            name!,
            SelectedType?.Value ?? "requests",
            SelectedFormat?.Value ?? "pdf",
            ToDateOnly(FromDate),
            ToDateOnly(ToDate),
            SelectedWorkshop?.Id,
            NeedsEntity ? EntityId.Trim() : null,
            DateTimeOffset.Now);
        Templates.Add(template);
        PersistTemplates();
        SelectedTemplate = template;
        OnPropertyChanged(nameof(HasTemplates));
        StatusMessage = $"Шаблон «{template.Name}» сохранён";
    }

    [RelayCommand]
    private async Task ApplyTemplateAsync()
    {
        if (SelectedTemplate is not { } template)
            return;
        SelectedType = Types.FirstOrDefault(x => x.Value == template.Type) ?? Types[0];
        SelectedFormat = Formats.FirstOrDefault(x => x.Value == template.Format) ?? Formats[0];
        FromDate = template.From is { } from ? new DateTimeOffset(from.ToDateTime(TimeOnly.MinValue)) : null;
        ToDate = template.To is { } to ? new DateTimeOffset(to.ToDateTime(TimeOnly.MinValue)) : null;
        SelectedWorkshop = template.WorkshopId is { } workshopId
            ? Workshops.FirstOrDefault(x => x.Id == workshopId) ?? SelectedWorkshop
            : SelectedWorkshop;
        EntityId = template.EntityId ?? "";
        StatusMessage = $"Применён шаблон «{template.Name}»";
        await Task.CompletedTask;
    }

    [RelayCommand]
    private async Task DeleteTemplateAsync()
    {
        if (SelectedTemplate is not { } template)
            return;
        if (_dialogs is not null &&
            !await _dialogs.ConfirmAsync("Удаление шаблона", $"Удалить шаблон «{template.Name}»?", "Удалить", "Отмена"))
            return;
        Templates.Remove(template);
        PersistTemplates();
        SelectedTemplate = Templates.FirstOrDefault();
        OnPropertyChanged(nameof(HasTemplates));
        StatusMessage = "Шаблон удалён";
    }

    private void LoadTemplates()
    {
        Templates.Clear();
        if (_settings is null)
            return;
        foreach (var template in _settings.ReportTemplates)
            Templates.Add(template);
        SelectedTemplate = Templates.FirstOrDefault();
        OnPropertyChanged(nameof(HasTemplates));
    }

    private void PersistTemplates() => _settings?.SaveReportTemplates(Templates);

    private bool ValidateParameters()
    {
        if (NeedsEntity && string.IsNullOrWhiteSpace(EntityId))
        {
            ErrorMessage = "Укажите ID объекта для карточки";
            return false;
        }
        if (FromDate is not null && ToDate is not null && ToDate < FromDate)
        {
            ErrorMessage = "Конец периода должен быть позже начала";
            return false;
        }
        return true;
    }

    private void ApplyPreviewData(ReportPreview preview)
    {
        _previewRows = preview.Rows;
        _sortKey = null;
        _sortDescending = false;
        PreviewTitle = preview.Title;
        GroupOptions = [new(null, "Без группировки"), .. preview.Columns.Select(x => new FilterOption(x.Key, x.Label))];
        OnPropertyChanged(nameof(GroupOptions));
        SelectedGroup = GroupOptions[0];

        PreviewBars.Clear();
        var max = Math.Max(1, preview.Series.Select(x => x.Value).DefaultIfEmpty(0).Max());
        for (var i = 0; i < preview.Series.Count; i++)
        {
            var item = preview.Series[i];
            PreviewBars.Add(new PreviewBar(item.Label, item.Value, Math.Max(4, Math.Round(item.Value / max * 120, 1)), BarColors[i % BarColors.Length]));
        }
        HasChart = PreviewBars.Count > 0;
        PreviewColumns = preview.Columns;
        OnPropertyChanged(nameof(PreviewColumns));
        PreviewSummary.Clear();
        foreach (var item in preview.Summary)
            PreviewSummary.Add(item);
        HasSummary = PreviewSummary.Count > 0;
        PreviewEmpty = PreviewRowsEmpty(preview);
        HasPreview = true;
        BuildHeaders();
        ApplyPreview();
    }

    private void BuildHeaders()
    {
        PreviewHeaders.Clear();
        for (var i = 0; i < PreviewColumns.Count; i++)
        {
            var column = PreviewColumns[i];
            var width = i == 0 ? 220d : column.Type == "number" ? 120d : 160d;
            var marker = _sortKey == column.Key ? (_sortDescending ? " ↓" : " ↑") : "";
            PreviewHeaders.Add(new PreviewHeader(column.Key, column.Label, width, marker));
        }
    }

    public List<ReportColumn> PreviewColumns { get; private set; } = [];

    private bool PreviewRowsEmpty(ReportPreview preview) => preview.Rows.Count == 0 && preview.Series.Count == 0;

    private void ApplyPreview()
    {
        PreviewDisplayRows.Clear();
        if (!HasPreview)
            return;

        IEnumerable<ReportPreviewRow> rows = _previewRows;
        if (_sortKey is not null)
        {
            var key = _sortKey;
            if (PreviewColumns.FirstOrDefault(x => x.Key == key)?.Type == "number")
            {
                rows = _sortDescending
                    ? rows.OrderByDescending(x => ParseNumber(x.Cell(key)))
                    : rows.OrderBy(x => ParseNumber(x.Cell(key)));
            }
            else
            {
                rows = _sortDescending
                    ? rows.OrderByDescending(x => x.Cell(key), StringComparer.CurrentCultureIgnoreCase)
                    : rows.OrderBy(x => x.Cell(key), StringComparer.CurrentCultureIgnoreCase);
            }
        }

        var groupKey = SelectedGroup?.Value;
        if (string.IsNullOrWhiteSpace(groupKey))
        {
            foreach (var row in rows)
                PreviewDisplayRows.Add(ToDisplayRow(row));
            return;
        }

        var groups = rows.GroupBy(x => string.IsNullOrWhiteSpace(x.Cell(groupKey)) ? "—" : x.Cell(groupKey))
            .OrderBy(x => x.Key, StringComparer.CurrentCultureIgnoreCase);
        foreach (var group in groups)
        {
            PreviewDisplayRows.Add(new PreviewDisplayRow([], $"{group.Key} · {group.Count()}"));
            foreach (var row in group)
                PreviewDisplayRows.Add(ToDisplayRow(row));
        }
    }

    private PreviewDisplayRow ToDisplayRow(ReportPreviewRow row) =>
        new(PreviewHeaders.Select(x => new PreviewCell(row.Cell(x.Key), x.Width)).ToList(), null);

    private static double ParseNumber(string text)
    {
        var normalized = (text ?? "").Replace(" ", "").Replace(',', '.');
        return double.TryParse(normalized, System.Globalization.NumberStyles.Any,
            System.Globalization.CultureInfo.InvariantCulture, out var value) ? value : 0;
    }

    private static DateOnly? ToDateOnly(DateTimeOffset? value) =>
        value is null ? null : DateOnly.FromDateTime(value.Value.LocalDateTime);

    private static string FormatSize(long bytes) => bytes switch
    {
        >= 1024 * 1024 => $"{bytes / 1024d / 1024d:0.##} МБ",
        >= 1024 => $"{bytes / 1024d:0.#} КБ",
        _ => $"{bytes} Б"
    };
}
