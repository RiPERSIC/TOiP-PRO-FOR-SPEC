using System.Text.Json.Serialization;
using Avalonia.Media;

namespace Toir.Prof.Desktop.Models;

public sealed record ScheduleEntry(
    string Id,
    string EquipmentId,
    string MaintenanceTypeId,
    DateOnly PlannedDate,
    string? BrigadeId,
    string Status,
    string? CancelReason,
    string? Note,
    DateTimeOffset CreatedAt,
    string? EquipmentName,
    string? EquipmentModel,
    string? EquipmentInventoryNumber,
    string? WorkshopId,
    string? MaintenanceTypeName,
    string? BrigadeCode)
{
    [JsonIgnore]
    public string StatusLabel => Labels.Status(Status);

    [JsonIgnore]
    public string EquipmentLabel => string.IsNullOrWhiteSpace(EquipmentName) ? EquipmentId : EquipmentName;

    [JsonIgnore]
    public string Title => $"{EquipmentLabel} · {MaintenanceTypeName ?? MaintenanceTypeId}";

    [JsonIgnore]
    public bool IsClosed => Status is "completed" or "done" or "cancelled" or "canceled";

    public bool IsOverdueOn(DateOnly today) => !IsClosed && PlannedDate < today;

    public bool IsSoonOn(DateOnly today) => !IsClosed && !IsOverdueOn(today) && PlannedDate <= today.AddDays(3);

    [JsonIgnore]
    public bool IsOverdue => IsOverdueOn(DateOnly.FromDateTime(DateTime.Today));

    [JsonIgnore]
    public bool IsSoon => IsSoonOn(DateOnly.FromDateTime(DateTime.Today));

    [JsonIgnore]
    public string RowBackground => IsOverdue ? "#FEE4E2" : IsSoon ? "#FEF0C7" : "Transparent";

    [JsonIgnore]
    public IBrush RowBrush => IsOverdue
        ? new SolidColorBrush(Color.Parse("#FEE4E2"))
        : IsSoon
            ? new SolidColorBrush(Color.Parse("#FEF0C7"))
            : Brushes.Transparent;

    [JsonIgnore]
    public string DueLabel => IsOverdue ? "Просрочено" : IsSoon ? "Ближайшие 3 дня" : "";
}

public sealed record ScheduleInput
{
    public string? EquipmentId { get; init; }
    public string? MaintenanceTypeId { get; init; }
    public DateOnly? PlannedDate { get; init; }
    public string? BrigadeId { get; init; }
    public string? Note { get; init; }
}
