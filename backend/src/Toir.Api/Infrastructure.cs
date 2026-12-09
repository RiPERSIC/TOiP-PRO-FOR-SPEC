using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Npgsql;
using NpgsqlTypes;

namespace Toir.Api;

public sealed record AppSettings(string ConnectionString, string JwtSecret, string Root, string[] CorsOrigins,
    int RateLimit = 100, int LoginRateLimit = 10, bool RequireHttps = false)
{
    public static AppSettings Load(string root)
    {
        var envFile = Path.Combine(root, ".env");
        if (File.Exists(envFile))
        foreach (var line in File.ReadLines(envFile))
        {
            var pair = line.Split('=', 2);
            if (pair.Length == 2 && !pair[0].TrimStart().StartsWith('#') && Environment.GetEnvironmentVariable(pair[0].Trim()) is null)
                Environment.SetEnvironmentVariable(pair[0].Trim(), pair[1].Trim().Trim('"'));
        }
        var secret = Environment.GetEnvironmentVariable("JWT_SECRET") ?? "";
        if (secret.Length < 32 || secret.StartsWith("REPLACE_"))
            throw new InvalidOperationException("Set JWT_SECRET to a random secret of at least 32 characters.");
        var cs = Environment.GetEnvironmentVariable("DATABASE_URL") ?? "Host=localhost;Database=toir;Username=toir;Password=toir-local";
        if (cs.StartsWith("postgresql://") || cs.StartsWith("postgres://"))
        {
            var u = new Uri(cs);
            var auth = u.UserInfo.Split(':', 2);
            cs = new NpgsqlConnectionStringBuilder
            {
                Host = u.Host,
                Port = u.Port > 0 ? u.Port : 5432,
                Database = u.AbsolutePath.Trim('/'),
                Username = Uri.UnescapeDataString(auth[0]),
                Password = auth.Length > 1 ? Uri.UnescapeDataString(auth[1]) : ""
            }.ConnectionString;
        }
        // Team requirement: short-lived physical connections, no connection pool.
        var builder = new NpgsqlConnectionStringBuilder(cs) { Pooling = false, ApplicationName = "ToirProf.Api", Timezone = "Europe/Moscow", Timeout = 15, CommandTimeout = 30 };
        return new(builder.ConnectionString, secret, root,
            (Environment.GetEnvironmentVariable("CORS_ORIGINS") ?? "http://localhost:5173,http://localhost:3000").Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries),
            int.TryParse(Environment.GetEnvironmentVariable("RATE_LIMIT"), out var r) ? r : 100,
            int.TryParse(Environment.GetEnvironmentVariable("LOGIN_RATE_LIMIT"), out var l) ? l : 10,
            (Environment.GetEnvironmentVariable("REQUIRE_HTTPS") ?? "false").Trim().ToLowerInvariant() is "1" or "true" or "yes" or "on");
    }
}

public sealed class Row : Dictionary<string, object?>
{
    public string Str(string key, string fallback = "") => TryGetValue(key, out var v) && v is not null ? Convert.ToString(v, CultureInfo.InvariantCulture)! : fallback;
    public decimal Num(string key) => TryGetValue(key, out var v) && v is not null ? Convert.ToDecimal(v, CultureInfo.InvariantCulture) : 0;
    public bool Bool(string key) => TryGetValue(key, out var v) && v is not null && Convert.ToBoolean(v);
    public DateTime? Time(string key) => TryGetValue(key, out var v) && v is DateTime d ? DateTime.SpecifyKind(d, DateTimeKind.Utc) : null;
    public DateOnly Day(string key) => this[key] is DateOnly d ? d : DateOnly.FromDateTime((DateTime)this[key]!);
}

public sealed class Db(NpgsqlConnection connection, NpgsqlTransaction? transaction = null)
{
    public NpgsqlConnection Connection => connection;
    public async Task<List<Row>> Query(string sql, params object?[] values)
    {
        await using var cmd = new NpgsqlCommand(sql, connection, transaction);
        for (var i = 0; i < values.Length; i++)
        {
            var value = values[i];
            if (value is JsonNode j)
                cmd.Parameters.Add(new NpgsqlParameter { NpgsqlDbType = NpgsqlDbType.Jsonb, Value = j.ToJsonString() });
            else
                cmd.Parameters.Add(new NpgsqlParameter { Value = value ?? DBNull.Value });
        }
        await using var reader = await cmd.ExecuteReaderAsync();
        var result = new List<Row>();
        while (await reader.ReadAsync())
        {
            var row = new Row();
            for (var i = 0; i < reader.FieldCount; i++)
                row[reader.GetName(i)] = reader.IsDBNull(i) ? null : reader.GetValue(i);
            result.Add(row);
        }
        return result;
    }
    public async Task<Row?> One(string sql, params object?[] values) => (await Query(sql, values)).FirstOrDefault();
    public async Task<Row> Insert(string table, IDictionary<string, object?> data)
    {
        var keys = data.Keys.Select(Ident).ToArray();
        return (await One($"INSERT INTO {Ident(table)} ({string.Join(',', keys)}) VALUES ({string.Join(',', Enumerable.Range(1, keys.Length).Select(i => "$" + i))}) RETURNING *", data.Values.ToArray()))!;
    }
    public Task<Row?> Update(string table, string id, IDictionary<string, object?> data) =>
        One($"UPDATE {Ident(table)} SET {string.Join(',', data.Keys.Select((k, i) => Ident(k) + "=$" + (i + 1)))} WHERE id=${data.Count + 1} RETURNING *", [.. data.Values, id]);
    public static string Ident(string value) => Regex.IsMatch(value, "^[a-z_]+$") ? '"' + value + '"' : throw new InvalidOperationException("Untrusted SQL identifier");
}

public sealed class ApiError(int status, string message, object? details = null) : Exception(message)
{
    public int Status { get; } = status;
    public object? Details { get; } = details;
    public string Code => Status switch { 400 => "VALIDATION_ERROR", 401 => "UNAUTHORIZED", 403 => "FORBIDDEN", 404 => "NOT_FOUND", 409 => "CONFLICT", 429 => "RATE_LIMITED", _ => "INTERNAL_ERROR" };
}

public static class Json
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { WriteIndented = false };
    public static object Ok(object? data = null, string message = "Операция выполнена") => new { success = true, data, message };
    public static string Hash(string input) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(input))).ToLowerInvariant();
    public static string Id() => Guid.NewGuid().ToString();
    public static DateTime Now => DateTime.UtcNow;
    public static readonly TimeZoneInfo Moscow = TimeZoneInfo.FindSystemTimeZoneById("Europe/Moscow");
    public static DateOnly Today => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(Now, Moscow));
    public static JsonObject Object(object? value) => JsonSerializer.SerializeToNode(value, Options)!.AsObject();
    public static string? Text(this JsonObject o, string key, bool required = false, int max = 5000)
    {
        if (!o.TryGetPropertyValue(key, out var node) || node is null)
        {
            if (required)
                throw new ApiError(400, "Обязательное поле: " + key);
            return null;
        }
        if (node is not JsonValue val || !val.TryGetValue<string>(out var text))
            throw new ApiError(400, "Ожидается строка: " + key);
        text = text.Trim();
        if ((required && text.Length == 0) || text.Length > max)
            throw new ApiError(400, "Некорректное поле: " + key);
        return text;
    }
    public static decimal Number(this JsonObject o, string key, decimal min = 0, bool required = true, int scale = 3)
    {
        if (o[key] is not JsonValue v || !v.TryGetValue<decimal>(out var n))
        {
            if (!required && o[key] is null)
                return 0;
            throw new ApiError(400, "Ожидается число: " + key);
        }
        if (n < min || n >= 100000000000m || decimal.Round(n, scale) != n)
            throw new ApiError(400, "Некорректное число: " + key);
        return n;
    }
    public static bool Flag(this JsonObject o, string key, bool fallback = true) => !o.ContainsKey(key) ? fallback : o[key]?.GetValueKind() == JsonValueKind.True ? true : o[key]?.GetValueKind() == JsonValueKind.False ? false : throw new ApiError(400, "Ожидается boolean: " + key);
    public static DateOnly? Date(this JsonObject o, string key, bool required = false)
    {
        var text = o.Text(key, required);
        if (text is null)
            return null;
        return DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : throw new ApiError(400, "Некорректная дата: " + key);
    }
    public static DateTime? Instant(this JsonObject o, string key)
    {
        var text = o.Text(key);
        if (text is null)
            return null;
        if (!Regex.IsMatch(text, @"(Z|[+-]\d\d:\d\d)$") || !DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.None, out var d))
            throw new ApiError(400, "Дата должна содержать часовой пояс: " + key);
        return d.UtcDateTime;
    }
    public static void Allowed(this JsonObject o, string names)
    {
        var set = names.Split(' ').ToHashSet();
        if (o.Any(p => !set.Contains(p.Key)))
            throw new ApiError(400, "Неизвестные поля: " + string.Join(", ", o.Select(x => x.Key).Where(k => !set.Contains(k))));
    }
    public static string Enum(this JsonObject o, string key, string values, string? fallback = null)
    {
        if (o.ContainsKey(key) && o[key] is null)
            throw new ApiError(400, "Поле не может быть null: " + key);
        var value = o.Text(key) ?? fallback;
        return value is not null && values.Split(' ').Contains(value) ? value : throw new ApiError(400, "Некорректное поле: " + key);
    }
}

public static class Wire
{
    private static readonly Dictionary<string, string> Special = new()
    {
        ["inventory_number"] = "inventoryNumber",
        ["serial_number"] = "factoryNumber",
        ["commissioned_on"] = "commissioningDate",
        ["started_on"] = "startDate",
        ["decommissioned_on"] = "decommissionedOn",
        ["period_days"] = "periodicityDays",
        ["active"] = "isActive",
        ["cause"] = "reason",
        ["report"] = "completionReport",
        ["schedule_id"] = "scheduleEntryId",
        ["created_by"] = "createdById",
        ["location"] = "storagePlace",
        ["unit_price"] = "priceAtWriteOff"
    };
    public static Dictionary<string, object?> Of(Row? row, string entity = "")
    {
        var result = new Dictionary<string, object?>();
        if (row is null)
            return result;
        foreach (var (key, original) in row)
        {
            if (new[] { "password_hash", "session_id", "refresh_hash", "deleted_at", "token_hash", "content" }.Contains(key))
                continue;
            var name = Special.GetValueOrDefault(key) ?? Regex.Replace(key, "_([a-z])", m => m.Groups[1].Value.ToUpperInvariant());
            if (key == "location" && entity == "equipment")
                name = "location";
            if (key == "created_by" && entity == "usage")
                name = "writtenOffById";
            object? value = original;
            if (key == "status")
                value = State(row.Str(key), entity);
            if (key == "period_days" && value is null)
                value = 0;
            if (key == "period_hours" && value is null)
                value = 0;
            result[name] = value;
        }
        if (entity == "order")
        {
            result["downtimeHours"] = row.Time("actual_start") is { } start ? Math.Round(Math.Max(0, ((row.Time("actual_end") ?? Json.Now) - start).TotalHours), 3) : 0;
            result["isOverdue"] = row.Time("planned_end") < Json.Now && !new[] { "completed", "closed", "cancelled" }.Contains(row.Str("status"));
        }
        return result;
    }
    public static string State(string value, string entity = "") => value switch { "cancelled" => "canceled", "in_repair" => "repair", "completed" when entity == "schedule" => "done", _ => value };
}
