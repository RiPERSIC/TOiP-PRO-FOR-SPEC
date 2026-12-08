namespace Toir.Prof.Desktop.Models;

/// <summary>Локальная сортировка оборудования: серверная сортировка может быть недоступна.</summary>
public static class EquipmentSorter
{
    public static List<Equipment> Sort(IEnumerable<Equipment> source, string? sortBy, string? sortDir)
    {
        var items = source.ToList();
        Comparison<Equipment> comparison = (sortBy ?? "inventoryNumber") switch
        {
            "name" => (a, b) => Text(a.Name, b.Name),
            "model" => (a, b) => Text(a.Model, b.Model),
            "status" => (a, b) => Text(a.StatusLabel, b.StatusLabel),
            "workshopId" => (a, b) => Text(a.WorkshopId, b.WorkshopId),
            "commissioningDate" => (a, b) => a.CommissioningDate.CompareTo(b.CommissioningDate),
            "startDate" => (a, b) => a.StartDate.CompareTo(b.StartDate),
            "location" => (a, b) => Text(a.Location, b.Location),
            _ => (a, b) => Text(a.InventoryNumber, b.InventoryNumber)
        };
        var descending = IsDescending(sortDir);
        items.Sort((a, b) => descending ? comparison(b, a) : comparison(a, b));
        return items;
    }

    internal static bool IsDescending(string? sortDir) =>
        string.Equals(sortDir, "desc", StringComparison.OrdinalIgnoreCase);

    internal static int Text(string? left, string? right) =>
        string.Compare(left ?? "", right ?? "", StringComparison.CurrentCultureIgnoreCase);
}

/// <summary>Локальная сортировка графика ТО (fallback, если сервер игнорирует sortBy/sortDir).</summary>
public static class ScheduleSorter
{
    public static List<ScheduleEntry> Sort(IEnumerable<ScheduleEntry> source, string? sortBy, string? sortDir)
    {
        var items = source.ToList();
        Comparison<ScheduleEntry> comparison = (sortBy ?? "plannedDate") switch
        {
            "equipmentName" => (a, b) => EquipmentSorter.Text(a.EquipmentLabel, b.EquipmentLabel),
            "equipmentInventoryNumber" => (a, b) => EquipmentSorter.Text(a.EquipmentInventoryNumber, b.EquipmentInventoryNumber),
            "maintenanceTypeName" => (a, b) => EquipmentSorter.Text(a.MaintenanceTypeName, b.MaintenanceTypeName),
            "status" => (a, b) => EquipmentSorter.Text(a.StatusLabel, b.StatusLabel),
            "brigadeCode" => (a, b) => EquipmentSorter.Text(a.BrigadeCode, b.BrigadeCode),
            "note" => (a, b) => EquipmentSorter.Text(a.Note, b.Note),
            _ => (a, b) => a.PlannedDate.CompareTo(b.PlannedDate)
        };
        var descending = EquipmentSorter.IsDescending(sortDir);
        items.Sort((a, b) => descending ? comparison(b, a) : comparison(a, b));
        return items;
    }
}
