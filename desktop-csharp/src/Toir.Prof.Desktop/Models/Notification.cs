using System.Text.Json.Serialization;

namespace Toir.Prof.Desktop.Models;

public sealed record Notification(
    string Id,
    string Type,
    string Title,
    string Body,
    string? Link,
    bool IsRead,
    DateTimeOffset CreatedAt,
    string Severity)
{
    [JsonIgnore]
    public string SeverityLabel => Labels.Severity(Severity);

    [JsonIgnore]
    public string CreatedLabel => CreatedAt.ToLocalTime().ToString("dd.MM.yyyy HH:mm");
}
