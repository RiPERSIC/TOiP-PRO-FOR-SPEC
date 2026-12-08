using System.Text.Json;
using Toir.Prof.Desktop.Models;

namespace Toir.Prof.Desktop.Services;

public sealed class ApiException : Exception
{
    public ApiException(
        int statusCode,
        string message,
        string? errorCode = null,
        JsonElement? details = null,
        TimeSpan? retryAfter = null,
        IReadOnlyList<FieldError>? fieldErrors = null)
        : base(message)
    {
        StatusCode = statusCode;
        ErrorCode = errorCode;
        Details = details;
        RetryAfter = retryAfter;
        FieldErrors = fieldErrors ?? [];
    }

    public int StatusCode { get; }
    public string? ErrorCode { get; }
    public JsonElement? Details { get; }
    public TimeSpan? RetryAfter { get; }
    public IReadOnlyList<FieldError> FieldErrors { get; }
    public bool IsNetworkError => StatusCode == 0;

    public string UserMessage => StatusCode switch
    {
        0 => Message,
        401 => "Сессия истекла. Войдите повторно.",
        403 => string.IsNullOrWhiteSpace(Message) ? "Недостаточно прав" : Message,
        404 => string.IsNullOrWhiteSpace(Message) ? "Объект не найден или недоступен" : Message,
        409 => Message,
        429 => RetryAfter is { } wait
            ? $"Слишком много запросов. Повторите через {Math.Max(1, (int)wait.TotalSeconds)} с."
            : Message,
        _ => string.IsNullOrWhiteSpace(Message) ? $"Ошибка сервера (HTTP {StatusCode})" : Message
    };

    public static ApiException Network(string message = "Ошибка соединения с сервером. Проверьте доступность сети.") =>
        new(0, message, "NETWORK_ERROR");
}
