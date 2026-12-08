using System.Text.Json;
using System.Text.Json.Serialization;

namespace Toir.Prof.Desktop.Models;

public sealed record ReportColumn(string Key, string Label, string? Type);

public sealed record ReportSeriesItem(string Label, double Value);

public sealed record ReportSummaryItem(string Label, string Value);

/// <summary>
/// Предпросмотр отчёта (POST /reports/preview). Строка хранит значения по ключам колонок.
/// </summary>
public sealed record ReportPreviewRow
{
    public ReportPreviewRow(IReadOnlyDictionary<string, string?> values)
    {
        Values = new Dictionary<string, string?>(values, StringComparer.Ordinal);
    }

    public IReadOnlyDictionary<string, string?> Values { get; }

    public string? this[string key] => Values.TryGetValue(key, out var value) ? value : null;

    public string Cell(string? key) =>
        key is not null && Values.TryGetValue(key, out var value) ? value ?? "" : "";
}

public sealed record ReportPreview(
    string Title,
    List<ReportColumn> Columns,
    List<ReportPreviewRow> Rows,
    List<ReportSeriesItem> Series,
    List<ReportSummaryItem> Summary)
{
    [JsonIgnore]
    public bool HasRows => Rows.Count > 0;

    [JsonIgnore]
    public bool HasSeries => Series.Count > 0;

    [JsonIgnore]
    public bool HasSummary => Summary.Count > 0;

    [JsonIgnore]
    public double SeriesMax => Series.Count == 0 ? 1 : Math.Max(1, Series.Max(x => x.Value));
}

/// <summary>Транспортный DTO ответа сервера. Значения строк — произвольный JSON.</summary>
public sealed record ReportPreviewDto(
    List<ReportColumn>? Columns,
    List<Dictionary<string, JsonElement>>? Rows,
    List<ReportSeriesItem>? Series,
    List<ReportSummaryItem>? Summary,
    string? Title = null);

public sealed record ReportPreviewRequest
{
    public string? Type { get; init; }
    public DateOnly? From { get; init; }
    public DateOnly? To { get; init; }
    public string? WorkshopId { get; init; }
    public string? EntityId { get; init; }
}

/// <summary>Сохранённые параметры отчёта (DR-05).</summary>
public sealed record ReportTemplate(
    string Id,
    string Name,
    string Type,
    string? Format,
    DateOnly? From,
    DateOnly? To,
    string? WorkshopId,
    string? EntityId,
    DateTimeOffset SavedAt)
{
    [JsonIgnore]
    public string Display => string.IsNullOrWhiteSpace(Name) ? Labels.ReportType(Type) : Name;
}
