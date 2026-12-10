using System.Text.Json.Serialization;

namespace Toir.Prof.Desktop.Models;

public sealed record WorkOrder(
    string Id,
    string Number,
    string EquipmentId,
    string? EquipmentName,
    string? EquipmentModel,
    string? MaintenanceTypeId,
    string? ScheduleEntryId,
    string? CreatedById,
    string? CreatedByName,
    string? BrigadeId,
    string? BrigadeCode,
    string Type,
    string Priority,
    string Description,
    string? Reason,
    string Status,
    DateTimeOffset PlannedStart,
    DateTimeOffset PlannedEnd,
    DateTimeOffset? ActualStart,
    DateTimeOffset? ActualEnd,
    string? CompletionReport,
    string? CancelReason,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    double DowntimeHours,
    bool IsOverdue)
{
    [JsonIgnore]
    public string StatusLabel => Labels.Status(Status);

    [JsonIgnore]
    public string PriorityLabel => Labels.Priority(Priority);

    [JsonIgnore]
    public string TypeLabel => Labels.OrderType(Type);

    [JsonIgnore]
    public string EquipmentLabel => string.IsNullOrWhiteSpace(EquipmentName) ? EquipmentId : EquipmentName;

    [JsonIgnore]
    public bool IsActive => Status is "created" or "assigned" or "in_progress" or "awaiting_parts";

    [JsonIgnore]
    public string BrigadeLabel => string.IsNullOrWhiteSpace(BrigadeCode) ? "—" : BrigadeCode;

    [JsonIgnore]
    public string StartLabel => (ActualStart ?? PlannedStart).ToLocalTime().ToString("dd.MM.yyyy HH:mm");

    [JsonIgnore]
    public string PlannedRange => $"{PlannedStart.ToLocalTime():dd.MM.yyyy HH:mm} — {PlannedEnd.ToLocalTime():dd.MM.yyyy HH:mm}";

    [JsonIgnore]
    public string ActualRange => ActualStart is null
        ? "—"
        : $"{ActualStart.Value.ToLocalTime():dd.MM.yyyy HH:mm} — {(ActualEnd is null ? "в работе" : ActualEnd.Value.ToLocalTime().ToString("dd.MM.yyyy HH:mm"))}";
}

public sealed record WorkOrderTimeline(string Id, string WorkOrderId, string Status, string? ChangedById, DateTimeOffset ChangedAt, string? ChangedByName = null)
{
    [JsonIgnore]
    public string StatusLabel => Labels.Status(Status);

    [JsonIgnore]
    public string ActorLabel => string.IsNullOrWhiteSpace(ChangedByName) ? "Сотрудник не указан" : ChangedByName;
}

public sealed record MaterialUsage(
    string Id,
    string WorkOrderId,
    string MaterialId,
    string? MaterialName,
    string? Unit,
    decimal Quantity,
    decimal PriceAtWriteOff,
    string Comment,
    string? WrittenOffById,
    DateTimeOffset CreatedAt)
{
    [JsonIgnore]
    public decimal Total => Quantity * PriceAtWriteOff;

    [JsonIgnore]
    public string QuantityLabel => Unit is null ? Quantity.ToString("0.###") : $"{Quantity:0.###} {Unit}";
}

public sealed record WorkOrderPhoto(
    string Id,
    string OrderId,
    string Kind,
    string FileName,
    string MimeType,
    DateTimeOffset CreatedAt,
    string Url)
{
    [JsonIgnore]
    public string KindLabel => Kind == "before" ? "До работ" : "После работ";
}

public sealed record WorkOrderDetail(
    WorkOrder WorkOrder,
    List<WorkOrderTimeline> Timeline,
    List<MaterialUsage> Materials,
    Equipment Equipment,
    Brigade? Brigade,
    User? CreatedBy);

public sealed record WorkOrderInput
{
    public string? EquipmentId { get; init; }
    public string? MaintenanceTypeId { get; init; }
    public string? Type { get; init; }
    public string? Priority { get; init; }
    public string? Description { get; init; }
    public string? Reason { get; init; }
    public string? BrigadeId { get; init; }
    public DateTimeOffset? PlannedStart { get; init; }
    public DateTimeOffset? PlannedEnd { get; init; }
}

public sealed record WorkOrderUpdate
{
    public string? Description { get; init; }
    public string? Reason { get; init; }
    public string? Type { get; init; }
    public string? Priority { get; init; }
    public string? BrigadeId { get; init; }
    public DateTimeOffset? PlannedStart { get; init; }
    public DateTimeOffset? PlannedEnd { get; init; }
}

public sealed record CompleteMaterialInput(string MaterialId, decimal Quantity);

public sealed record CompleteInput(string Report, List<CompleteMaterialInput>? Materials, DateTimeOffset? ActualEnd);

public sealed record UsageInput(string MaterialId, decimal Quantity, string? Comment);
