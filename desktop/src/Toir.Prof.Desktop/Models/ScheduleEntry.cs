using System.Text.Json.Serialization;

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
}

public sealed record ScheduleInput
{
    public string? EquipmentId { get; init; }
    public string? MaintenanceTypeId { get; init; }
    public DateOnly? PlannedDate { get; init; }
    public string? BrigadeId { get; init; }
    public string? Note { get; init; }
}
