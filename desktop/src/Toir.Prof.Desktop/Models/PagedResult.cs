namespace Toir.Prof.Desktop.Models;

public sealed record PagedResult<T>(
    List<T> Items,
    int Total,
    int Page,
    int PageSize)
{
    public int TotalPages => PageSize <= 0 ? 1 : Math.Max(1, (int)Math.Ceiling(Total / (double)PageSize));
}
