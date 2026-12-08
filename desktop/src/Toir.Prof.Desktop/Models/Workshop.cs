namespace Toir.Prof.Desktop.Models;

public sealed record Workshop(string Id, string? ShortName, string Name, string? Code = null)
{
    public string Display => string.IsNullOrWhiteSpace(ShortName) ? Name : $"{ShortName} · {Name}";
}

public sealed record WorkshopInput(string Code, string Name);
