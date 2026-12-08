using System.Text.Json.Serialization;
using Avalonia.Media;

namespace Toir.Prof.Desktop.Models;

public sealed record Equipment(
    string Id,
    string InventoryNumber,
    string Name,
    string Model,
    string? FactoryNumber,
    string WorkshopId,
    string Status,
    DateOnly CommissioningDate,
    DateOnly StartDate,
    DateOnly? DecommissionedOn,
    string? Manufacturer,
    DateOnly? WarrantyUntil,
    string? PassportUrl,
    string? Location,
    DateTimeOffset? CreatedAt,
    DateTimeOffset? UpdatedAt)
{
    [JsonIgnore]
    public string StatusLabel => Labels.Status(Status);

    [JsonIgnore]
    public string StatusColor => Status switch
    {
        "active" => "#176B4D",
        "repair" => "#A85A00",
        "idle" => "#6B7280",
        "decommissioned" => "#374151",
        _ => "#374151"
    };

    [JsonIgnore]
    public IBrush StatusBrush => new SolidColorBrush(Color.Parse(StatusColor));

    [JsonIgnore]
    public string Title => $"{Name} · {Model}";

    [JsonIgnore]
    public string InventoryLabel => $"Инв. № {InventoryNumber}";
}

public sealed record EquipmentStatusCount(string Status, int Count)
{
    [JsonIgnore]
    public string StatusLabel => Labels.Status(Status);
}

public sealed record EquipmentStatusHistory(string Id, string EquipmentId, string? Status, DateTimeOffset ChangedAt);

public sealed record EquipmentDetail(
    Equipment Equipment,
    Workshop? Workshop,
    List<EquipmentStatusHistory> History,
    List<WorkOrder> WorkOrders,
    List<ScheduleEntry> Schedule,
    double TotalDowntimeHours);

public sealed record EquipmentDocument(string Id, string Title, string Body, string? Url);

public sealed record EquipmentInput
{
    public string? Name { get; init; }
    public string? Model { get; init; }
    public string? WorkshopId { get; init; }
    public DateOnly? CommissioningDate { get; init; }
    public string? InventoryNumber { get; init; }
    public string? FactoryNumber { get; init; }
    public DateOnly? StartDate { get; init; }
    public string? Location { get; init; }
    public string? Status { get; init; }
    public string? Manufacturer { get; init; }
    public DateOnly? WarrantyUntil { get; init; }
    public string? PassportUrl { get; init; }
    public string? Comment { get; init; }
}

public sealed record DocumentInput(string Title, string Body);
