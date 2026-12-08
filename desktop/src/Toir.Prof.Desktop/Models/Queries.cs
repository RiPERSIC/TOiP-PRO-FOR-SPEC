namespace Toir.Prof.Desktop.Models;

public sealed record EquipmentQuery
{
    public int Page { get; init; } = 1;
    public int PageSize { get; init; } = 50;
    public string? Search { get; init; }
    public string? Status { get; init; }
    public string? WorkshopId { get; init; }
    public string? Model { get; init; }
    public string? SortBy { get; init; }
    public string? SortDir { get; init; }
}

public sealed record WorkOrderQuery
{
    public int Page { get; init; } = 1;
    public int PageSize { get; init; } = 25;
    public string? Search { get; init; }
    public string? Status { get; init; }
    public string? Priority { get; init; }
    public string? Type { get; init; }
    public string? BrigadeId { get; init; }
    public bool Overdue { get; init; }
    public DateOnly? From { get; init; }
    public DateOnly? To { get; init; }
    public string? Sort { get; init; }
    public string? Order { get; init; }
}

public sealed record ScheduleQuery
{
    public int Page { get; init; } = 1;
    public int PageSize { get; init; } = 25;
    public string? Search { get; init; }
    public string? Status { get; init; }
    public string? MaintenanceTypeId { get; init; }
    public bool OverdueOnly { get; init; }
    public bool UpcomingOnly { get; init; }
    public DateOnly? From { get; init; }
    public DateOnly? To { get; init; }
    public string? SortBy { get; init; }
    public string? SortDir { get; init; }
}

public sealed record MaterialQuery
{
    public string? Search { get; init; }
    public bool LowStock { get; init; }
}
