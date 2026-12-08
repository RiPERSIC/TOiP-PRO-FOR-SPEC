using System.Text.Json;
using System.Text.Json.Serialization;

namespace Toir.Prof.Desktop.Models;

public sealed record AuditEntry(
    long Id,
    string? ActorId,
    string Entity,
    string EntityId,
    string Action,
    JsonElement? OldData,
    JsonElement? NewData,
    string? Ip,
    DateTimeOffset CreatedAt)
{
    [JsonIgnore]
    public string OldJson => Pretty(OldData);

    [JsonIgnore]
    public string NewJson => Pretty(NewData);

    [JsonIgnore]
    public string CreatedLabel => CreatedAt.ToLocalTime().ToString("dd.MM.yyyy HH:mm:ss");

    private static string Pretty(JsonElement? value)
    {
        if (value is null || value.Value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
            return "—";
        try
        {
            return JsonSerializer.Serialize(value.Value, new JsonSerializerOptions { WriteIndented = true });
        }
        catch (JsonException)
        {
            return value.Value.ToString();
        }
    }
}
