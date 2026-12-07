namespace Toir.Prof.Desktop.Models;

public static class LinkRouter
{
    public static (string Route, string? Id) Parse(string? link)
    {
        if (string.IsNullOrWhiteSpace(link))
            return ("dashboard", null);
        var parts = link.Split('/', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (parts.Length == 0)
            return ("dashboard", null);
        var id = parts.Length > 1 ? parts[1] : null;
        return parts[0] switch
        {
            "work-orders" => ("work-order", id),
            "equipment" => ("equipment-detail", id),
            "maintenance-schedule" => ("schedule", id),
            "materials" => ("materials", id),
            "brigades" => ("brigades", id),
            "users" => ("users", id),
            _ => ("dashboard", null)
        };
    }
}
