using System.Text.Json;
using System.Text.Json.Serialization;

namespace Toir.Prof.Desktop.Models;

public sealed record ApiEnvelope<T>(
    bool Success,
    T? Data,
    string Message,
    [property: JsonPropertyName("error_code")] string? ErrorCode,
    JsonElement? Details);

public sealed record LoginResult(
    string AccessToken,
    string RefreshToken,
    int ExpiresIn,
    User User);

public sealed record FieldError(string Field, string Message);
