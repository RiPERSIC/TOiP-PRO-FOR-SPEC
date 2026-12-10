using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Toir.Api;

// Custom 1C HTTP-service protocol v1; the supplied local simulator uses this same wire contract.
public static class OneC
{
    public static void Map(Api api, RouteGroupBuilder g)
    {
        OneCBridge.Map(api, g);
        api.Map(g, "GET", "/integrations/1c/status", async c =>
        {
            if (Environment.GetEnvironmentVariable("ONEC_LEGACY_DEMO") != "1") return await OneCBridge.Status(c);
            c.Require("admin", "engineer");
            var pending = await c.Db.One("SELECT count(*) n FROM material_usages u WHERE NOT EXISTS(SELECT 1 FROM onec_deliveries d WHERE d.usage_id=u.id)");
            var history = await c.Db.Query("SELECT id,created_at,result FROM integration_log WHERE system='1c' ORDER BY created_at DESC,id LIMIT 20");
            return new { configured = !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("ONEC_URL")), pending = pending!.Num("n"), history = history.Select(x => new { id = x.Str("id"), createdAt = x["created_at"], result = JsonNode.Parse(x.Str("result")) }) };
        });
        api.Map(g, "POST", "/integrations/1c/sync", Sync);
    }

    private static async Task<object?> Sync(Call c)
    {
        if (Environment.GetEnvironmentVariable("ONEC_LEGACY_DEMO") != "1") return await OneCBridge.Request(c);
        c.Require("admin", "engineer");
        c.Body.Allowed("");
        // One exchange at a time, including calls from the /api alias.
        if (!(await c.Db.One("SELECT pg_try_advisory_xact_lock(82734195) locked"))!.Bool("locked"))
            throw new ApiError(409, "Обмен с 1С уже выполняется");
        var exchangeId = Json.Id();
        try
        {
            var raw = Environment.GetEnvironmentVariable("ONEC_URL") ?? "";
            if (!Uri.TryCreate(raw.TrimEnd('/') + "/", UriKind.Absolute, out var address) ||
                address.Scheme is not ("http" or "https") || address.UserInfo.Length != 0 || address.Query.Length != 0 || address.Fragment.Length != 0 ||
                (address.Scheme == "http" && !address.IsLoopback))
                throw new ExchangeError("Задайте ONEC_URL: HTTPS-сервис 1С или HTTP на localhost для демо");
            using var handler = new HttpClientHandler { AllowAutoRedirect = false };
            using var http = new HttpClient(handler) { BaseAddress = address, Timeout = TimeSpan.FromSeconds(10), MaxResponseContentBufferSize = 1024 * 1024 };
            var user = Environment.GetEnvironmentVariable("ONEC_USER") ?? "";
            var password = Environment.GetEnvironmentVariable("ONEC_PASSWORD") ?? "";
            if (user.Length != 0)
                http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes(user + ":" + password)));
            var catalog = await Exchange(http, HttpMethod.Get, "materials", null);
            catalog.Allowed("version materials");
            if (catalog.Text("version", true) != "1.0" || catalog["materials"] is not JsonArray list || list.Count > 1000)
                throw new ExchangeError("Неверная версия или размер каталога 1С");
            var materials = new List<(string External, string Code, string Name, string Unit, decimal Price)>();
            var ids = new HashSet<string>();
            var codes = new HashSet<string>();
            foreach (var node in list)
            {
                var b = node as JsonObject ?? throw new ExchangeError("Материал должен быть объектом");
                b.Allowed("externalId code name unit price");
                var m = (External: b.Text("externalId", true, 80)!, Code: b.Text("code", true, 100)!, Name: b.Text("name", true, 200)!, Unit: b.Text("unit", true, 30)!, Price: b.Number("price", scale: 2));
                if (!ids.Add(m.External) || !codes.Add(m.Code))
                    throw new ExchangeError("Дубликаты материалов в ответе 1С");
                var link = await c.Db.One("SELECT material_id FROM onec_material_links WHERE external_id=$1", m.External);
                var local = await c.Db.One("SELECT id,unit FROM materials WHERE code=$1", m.Code);
                if (link is not null && (local is null || link.Str("material_id") != local.Str("id")))
                    throw new ExchangeError("Код связанного материала 1С изменён; требуется ручная сверка");
                if (local is not null)
                {
                    var other = await c.Db.One("SELECT external_id FROM onec_material_links WHERE material_id=$1 AND external_id<>$2", local.Str("id"), m.External);
                    if (other is not null || local.Str("unit") != m.Unit)
                        throw new ExchangeError("Конфликт привязки или единицы измерения материала; требуется ручная сверка");
                }
                materials.Add(m);
            }
            var usages = await c.Db.Query("""
                SELECT u.id,u.quantity,u.unit_price,u.created_at,w.number order_number,
                  e.inventory_number,m.code,m.unit,l.external_id
                FROM material_usages u JOIN work_orders w ON w.id=u.work_order_id
                JOIN equipment e ON e.id=w.equipment_id JOIN materials m ON m.id=u.material_id
                LEFT JOIN onec_material_links l ON l.material_id=m.id
                WHERE NOT EXISTS(SELECT 1 FROM onec_deliveries d WHERE d.usage_id=u.id)
                ORDER BY u.created_at,u.id LIMIT 200
                """);
            var documents = usages.Select(u => new { id = u.Str("id"), orderNumber = u.Str("order_number"), inventoryNumber = u.Str("inventory_number"), materialCode = u.Str("code"), unit = u.Str("unit"), quantity = u.Num("quantity"), price = u.Num("unit_price"), occurredAt = u["created_at"] }).ToArray();
            // Documents carry immutable ids. A remote success followed by a lost local commit is safe to retry.
            var receipt = await Exchange(http, HttpMethod.Post, "writeoffs", new { version = "1.0", exchangeId, documents });
            receipt.Allowed("version accepted");
            if (receipt.Text("version", true) != "1.0" || receipt["accepted"] is not JsonArray accepted)
                throw new ExchangeError("Некорректное подтверждение 1С");
            var batch = usages.Select(x => x.Str("id")).ToHashSet();
            var confirmed = new Dictionary<string, string>();
            foreach (var node in accepted)
            {
                var b = node as JsonObject ?? throw new ExchangeError("Некорректное подтверждение документа");
                b.Allowed("id remoteId");
                var id = b.Text("id", true, 80)!;
                if (!batch.Contains(id) || !confirmed.TryAdd(id, b.Text("remoteId", true, 100)!))
                    throw new ExchangeError("Подтверждён неизвестный или повторный документ");
            }
            // Validate both replies before changing local data. SAVEPOINT preserves a failure log on DB conflicts.
            await c.Db.Query("SAVEPOINT onec_apply");
            try
            {
                foreach (var m in materials)
                {
                    var row = await c.Db.One("""
                        INSERT INTO materials(code,name,unit,price,quantity,min_quantity)
                        VALUES($1,$2,$3,$4,0,0) ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name,price=EXCLUDED.price
                        RETURNING id
                        """, m.Code, m.Name, m.Unit, m.Price);
                    await c.Db.Query("INSERT INTO onec_material_links(external_id,material_id) VALUES($1,$2) ON CONFLICT(external_id) DO UPDATE SET synced_at=clock_timestamp()", m.External, row!.Str("id"));
                }
                foreach (var (id, remote) in confirmed)
                    await c.Db.Query("INSERT INTO onec_deliveries(usage_id,remote_id) VALUES($1,$2)", id, remote);
            }
            catch (Npgsql.PostgresException)
            {
                await c.Db.Query("ROLLBACK TO SAVEPOINT onec_apply");
                throw new ExchangeError("Конфликт данных при сохранении; обмен можно повторить");
            }
            var pending = (await c.Db.One("SELECT count(*) n FROM material_usages u WHERE NOT EXISTS(SELECT 1 FROM onec_deliveries d WHERE d.usage_id=u.id)"))!.Num("n");
            var result = new { exchangeId, status = pending > 0 ? "partial" : "success", system = "1С", sent = confirmed.Count, received = materials.Count, pending, message = pending > 0 ? "Обмен выполнен; остались неподтверждённые списания" : "Обмен выполнен" };
            await Log(c, result);
            return result;
        }
        catch (Exception ex) when (ex is ExchangeError or HttpRequestException or TaskCanceledException or JsonException or ApiError or InvalidOperationException)
        {
            // Never expose remote bodies, URLs, credentials or exception messages from HTTP libraries.
            var message = ex is ExchangeError ? ex.Message : ex is HttpRequestException or TaskCanceledException ? "Сервис 1С недоступен или не ответил вовремя. Повторите обмен" : "Сервис 1С вернул некорректные данные";
            var failure = new { exchangeId, status = "failed", sent = 0, received = 0, message };
            await Log(c, failure);
            return Results.Json(new { success = false, data = failure, message, error_code = "ONEC_EXCHANGE_FAILED" }, Json.Options, statusCode: 502);
        }
    }
    private static Task<Row> Log(Call c, object result) => c.Db.Insert("integration_log", new Row { ["actor_id"] = c.User["id"], ["system"] = "1c", ["result"] = Json.Object(result) });
    private static async Task<JsonObject> Exchange(HttpClient http, HttpMethod method, string path, object? body)
    {
        using var request = new HttpRequestMessage(method, path);
        if (body is not null) request.Content = new StringContent(JsonSerializer.Serialize(body, Json.Options), Encoding.UTF8, "application/json");
        using var response = await http.SendAsync(request);
        if (!response.IsSuccessStatusCode) throw new ExchangeError("Сервис 1С отклонил запрос (HTTP " + (int)response.StatusCode + ")");
        var text = await response.Content.ReadAsStringAsync();
        return JsonNode.Parse(text) as JsonObject ?? throw new ExchangeError("Сервис 1С вернул не JSON-объект");
    }
    private sealed class ExchangeError(string message) : Exception(message);
}
