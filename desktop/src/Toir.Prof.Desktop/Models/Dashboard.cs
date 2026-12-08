using System.Text.Json.Serialization;

namespace Toir.Prof.Desktop.Models;

public sealed record DashboardKpis(
    int EquipmentTotal,
    int EquipmentInRepair,
    int ActiveWorkOrders,
    int OverdueWorkOrders,
    int CompletedThisMonth,
    double CompletionRatePct,
    double DowntimeHoursMonth,
    double DowntimeTrendPct,
    double AvgCompletionDays,
    double AvgCompletionTrendDays,
    double ScheduleCompletionPct,
    int ScheduleMonthPlan,
    int OrdersToday = 0);

public sealed record RequestsByWorkshop(string WorkshopId, int Created, int Completed);

public sealed record DynamicsPoint(DateOnly Date, int Created, int Completed);

public sealed record DowntimeTopItem(string EquipmentId, string Label, double Hours);

public sealed record Violation(string Id, string Kind, string Severity, string Text, string? Link)
{
    [JsonIgnore]
    public string KindLabel => Labels.ViolationKind(Kind);

    [JsonIgnore]
    public string SeverityLabel => Labels.Severity(Severity);
}

public sealed record Dashboard(
    DashboardKpis Kpis,
    List<EquipmentStatusCount> EquipmentStatus,
    List<RequestsByWorkshop> RequestsByWorkshop,
    List<DynamicsPoint> Dynamics30d,
    List<DowntimeTopItem> DowntimeTop,
    List<Violation> Violations,
    List<WorkOrder> RecentWorkOrders);

public sealed record ExportResult(
    string Url,
    DateTimeOffset ExpiresAt,
    string Filename,
    string MimeType,
    long Size,
    string DownloadMode,
    string OwnerId);

public sealed record ExportRequest
{
    public string? Type { get; init; }
    public string? Format { get; init; }
    public DateOnly? From { get; init; }
    public DateOnly? To { get; init; }
    public string? WorkshopId { get; init; }
    public string? EntityId { get; init; }
}

public sealed record MarkAllResult(int Updated);
