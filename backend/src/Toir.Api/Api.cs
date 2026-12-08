using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Nodes;
using Npgsql;

namespace Toir.Api;

public sealed class Call(HttpContext http, Db db, Row user, JsonObject body)
{
    public HttpContext Http => http;
    public Db Db => db;
    public Row User => user;
    public JsonObject Body => body;
    public List<HubEvent> Events { get; } = [];
    public string Id => http.Request.RouteValues["item_id"]?.ToString() ?? "";
    public string? Q(string key) => http.Request.Query[key].FirstOrDefault();
    public string[] Csv(string key) => (Q(key) ?? "").Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
    public void Require(params string[] roles) => Security.Require(user, roles);
    public void Emit(string type, string? id, string? status) => Events.Add(new HubEvent(type, id ?? "", status ?? "", Json.Now));
    public (int page, int size) Paging()
    {
        if (!int.TryParse(Q("page") ?? "1", out var p) || !int.TryParse(Q("pageSize") ?? "25", out var s) || p < 1 || s is < 1 or > 200)
            throw new ApiError(400, "page >= 1; pageSize от 1 до 200");
        return (p, s);
    }
}

public sealed class Api(NpgsqlDataSource dataSource, Security security, EventHub events)
{
    public void Map(RouteGroupBuilder group, string method, string path, Func<Call, Task<object?>> action, bool anonymous = false, int status = 200, bool idempotent = false)
    {
        group.MapMethods(path, [method], async (HttpContext http) =>
        {
            await using var connection = await dataSource.OpenConnectionAsync();
            await using var transaction = await connection.BeginTransactionAsync();
            var db = new Db(connection, transaction);
            var user = anonymous ? new Row() : await security.Authenticate(db, http);
            JsonObject body = [];
            if (http.Request.ContentType?.StartsWith("application/json", StringComparison.OrdinalIgnoreCase) == true)
            {
                try
                {
                    body = (await JsonNode.ParseAsync(http.Request.Body))?.AsObject() ?? throw new ApiError(400, "Ожидается JSON object");
                }
                catch (JsonException) { throw new ApiError(400, "Некорректный JSON"); }
                catch (InvalidOperationException) { throw new ApiError(400, "Ожидается JSON object"); }
            }
            var call = new Call(http, db, user, body);
            var key = http.Request.Headers["Idempotency-Key"].FirstOrDefault();
            string? signature = null;
            if (idempotent && !string.IsNullOrEmpty(key))
            {
                if (key.Length > 128)
                    throw new ApiError(400, "Idempotency-Key: максимум 128 символов");
                // Canonicalize keys so semantically identical JSON bodies produce the same signature.
                signature = Json.Hash(method + ":" + http.Request.Path + ":" + Canonical(body));
                await db.Query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", user.Str("id") + ":" + key);
                var previous = await db.One("SELECT * FROM idempotency_keys WHERE user_id=$1 AND key=$2", user.Str("id"), key);
                if (previous is not null)
                {
                    if (previous.Str("request_hash") != signature)
                        throw new ApiError(409, "Idempotency-Key использован для другого запроса");
                    await transaction.CommitAsync();
                    return Results.Json(JsonNode.Parse(previous.Str("response")), Json.Options, statusCode: (int)previous.Num("status"));
                }
            }
            var value = await action(call);
            if (value is IResult file)
            {
                await transaction.CommitAsync();
                events.Publish(call.Events);
                return file;
            }
            var envelope = Json.Ok(value);
            if (signature is not null)
                await db.Insert("idempotency_keys", new Row { ["user_id"] = user.Str("id"), ["key"] = key, ["request_hash"] = signature, ["status"] = status, ["response"] = JsonSerializer.SerializeToNode(envelope, Json.Options) });
            await transaction.CommitAsync();
            events.Publish(call.Events);
            return Results.Json(envelope, Json.Options, statusCode: status);
        }).WithMetadata(new ApiRoute(method, path));
    }
    private static string Canonical(JsonNode? node) => node switch
    {
        JsonObject o => "{" + string.Join(',', o.OrderBy(x => x.Key, StringComparer.Ordinal).Select(p => JsonSerializer.Serialize(p.Key) + ":" + Canonical(p.Value))) + "}",
        JsonArray a => "[" + string.Join(',', a.Select(Canonical)) + "]",
        _ => node?.ToJsonString() ?? "null"
    };
}
public sealed record ApiRoute(string Method, string Path);
