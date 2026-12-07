using System.Text.Json.Serialization;

namespace Toir.Prof.Desktop.Models;

public sealed record User(
    string Id,
    string Email,
    string? Phone,
    string FullName,
    string Position,
    string Role,
    string? WorkshopId,
    string? BrigadeId,
    bool IsActive,
    DateTimeOffset CreatedAt)
{
    [JsonIgnore]
    public string RoleLabel => Labels.Role(Role);

    [JsonIgnore]
    public string Initials
    {
        get
        {
            var parts = FullName.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            return parts.Length switch
            {
                0 => "?",
                1 => parts[0][..1].ToUpperInvariant(),
                _ => (parts[0][..1] + parts[1][..1]).ToUpperInvariant()
            };
        }
    }

    [JsonIgnore]
    public bool CanManageDirectories => Role is "admin" or "engineer";

    [JsonIgnore]
    public bool CanCreateOrders => Role is "admin" or "engineer" or "master";

    [JsonIgnore]
    public bool CanWork => Role is "admin" or "master" or "brigade_member";

    [JsonIgnore]
    public bool IsAdmin => Role == "admin";

    [JsonIgnore]
    public bool CanAudit => Role is "admin" or "manager";
}
