namespace Toir.Prof.Desktop.Models;

public sealed record UserCreateInput
{
    public string? Email { get; init; }
    public string? Password { get; init; }
    public string? FullName { get; init; }
    public string? Position { get; init; }
    public string? Phone { get; init; }
    public string? Role { get; init; }
    public string? WorkshopId { get; init; }
    public string? BrigadeId { get; init; }
    public bool? IsActive { get; init; }
}

public sealed record UserUpdateInput
{
    public string? Password { get; init; }
    public string? FullName { get; init; }
    public string? Position { get; init; }
    public string? Phone { get; init; }
    public string? Role { get; init; }
    public string? WorkshopId { get; init; }
    public string? BrigadeId { get; init; }
    public bool? IsActive { get; init; }
}
