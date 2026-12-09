namespace Toir.Prof.Desktop.Models;

public sealed record OneCSyncResult(string Status, int Sent, int Received, int Pending, string Message);
public sealed record OneCHistory(string Id, DateTimeOffset CreatedAt, OneCSyncResult Result)
{
    private string StatusLabel => Result.Status switch { "success" => "Успешно", "partial" => "Частично", "failed" => "Ошибка", _ => Result.Status };
    public string Summary => $"{CreatedAt.ToLocalTime():dd.MM.yyyy HH:mm} · {StatusLabel} · отправлено {Result.Sent}, получено {Result.Received} · {Result.Message}";
}
public sealed record OneCStatus(bool Configured, int Pending, List<OneCHistory> History);
