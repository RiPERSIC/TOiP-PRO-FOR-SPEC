using System.Text.Json.Serialization;

namespace Toir.Prof.Desktop.Models;

public sealed record Material(
    string Id,
    string Code,
    string Name,
    string Unit,
    decimal Quantity,
    decimal MinQuantity,
    decimal Price,
    string? StoragePlace,
    string? Supplier,
    bool IsActive)
{
    [JsonIgnore]
    public bool IsLowStock => Quantity <= MinQuantity;

    [JsonIgnore]
    public decimal StockValue => Quantity * Price;

    [JsonIgnore]
    public string StockLabel => $"{Quantity:0.###} {Unit}";
}

public sealed record MaterialDetail(Material Material, List<MaterialUsage> Usages);

public sealed record MaterialInput
{
    public string? Name { get; init; }
    public string? Unit { get; init; }
    public decimal? Quantity { get; init; }
    public decimal? MinQuantity { get; init; }
    public decimal? Price { get; init; }
    public string? StoragePlace { get; init; }
    public string? Supplier { get; init; }
    public string? Code { get; init; }
}
