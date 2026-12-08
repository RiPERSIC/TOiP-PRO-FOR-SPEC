namespace Toir.Prof.Desktop.Models;

public sealed record MaintenanceType(
    string Id,
    string Code,
    string Name,
    string Description,
    int PeriodicityDays,
    decimal DurationHours,
    bool RequiresStop,
    bool IsActive)
{
    public string Display => $"{Code} · {Name}";
}
