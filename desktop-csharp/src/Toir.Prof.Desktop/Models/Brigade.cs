using System.Text.Json.Serialization;

namespace Toir.Prof.Desktop.Models;

public sealed record Brigade(
    string Id,
    string Code,
    string Name,
    string Specialization,
    string? WorkshopId,
    string? WorkshopName,
    string? LeaderId,
    bool IsActive,
    List<User> Members,
    List<string> MemberIds,
    int ActiveOrders,
    int LoadPct)
{
    [JsonIgnore]
    public User? Leader => Members.FirstOrDefault(x => x.Id == LeaderId);

    [JsonIgnore]
    public string LeaderName => Leader?.FullName ?? "Не назначен";

    [JsonIgnore]
    public string MembersLabel => $"{Members.Count} чел.";
}

public sealed record BrigadeInput(string Code, string Name, string Specialization, string WorkshopId, bool IsActive = true);
