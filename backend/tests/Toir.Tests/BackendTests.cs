using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Toir.Api;

[assembly: CollectionBehavior(DisableTestParallelization = true)]

namespace Toir.Tests;

public sealed class Server : IAsyncLifetime
{
    public WebApplicationFactory<Program> Factory { get; private set; } = null!;
    public AppSettings Settings { get; private set; } = null!;
    public NpgsqlDataSource Source { get; private set; } = null!;
    public async Task InitializeAsync()
    {
        var url = Environment.GetEnvironmentVariable("TEST_DATABASE_URL") ?? throw new InvalidOperationException("Set TEST_DATABASE_URL to a disposable database named toir_test*. Tests truncate only this database.");
        var root = AppContext.BaseDirectory;
        while (!File.Exists(Path.Combine(root, "sql", "schema.sql")))
            root = Directory.GetParent(root)?.FullName ?? throw new InvalidOperationException("Cannot locate project root");
        Environment.SetEnvironmentVariable("DATABASE_URL", url);
        Environment.SetEnvironmentVariable("JWT_SECRET", "isolated-csharp-tests-secret-at-least-32-characters");
        Environment.SetEnvironmentVariable("TOIR_ROOT", root);
        Environment.SetEnvironmentVariable("RATE_LIMIT", "10000");
        Environment.SetEnvironmentVariable("LOGIN_RATE_LIMIT", "10000");
        Environment.SetEnvironmentVariable("DISABLE_HOUSEKEEPING", "1");
        Settings = AppSettings.Load(root);
        if (!new NpgsqlConnectionStringBuilder(Settings.ConnectionString).Database!.StartsWith("toir_test", StringComparison.Ordinal))
            throw new InvalidOperationException("Refusing to truncate a non-test database");
        Source = NpgsqlDataSource.Create(Settings.ConnectionString);
        await Bootstrap.Migrate(Settings, Source);
        Factory = new WebApplicationFactory<Program>();
    }
    public async Task Reset()
    {
        await using (var conn = await Source.OpenConnectionAsync())
        {
            var db = new Db(conn);
            var tables = await db.Query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'schema_migrations'");
            await db.Query("TRUNCATE " + string.Join(',', tables.Select(x => Db.Ident(x.Str("tablename")))) + " RESTART IDENTITY CASCADE");
        }
        await Bootstrap.Seed(Settings, Source);
    }
    public async Task DisposeAsync()
    {
        Factory.Dispose();
        await Source.DisposeAsync();
    }
}

public sealed class BackendTests(Server server) : IClassFixture<Server>, IAsyncLifetime
{
    private HttpClient client = null!;
    public async Task InitializeAsync()
    {
        await server.Reset();
        client = server.Factory.CreateClient();
    }
    public Task DisposeAsync()
    {
        client.Dispose();
        return Task.CompletedTask;
    }
    private async Task<JsonNode> Send(string method, string path, object? body = null, int status = 200, string? token = null, string? key = null)
    {
        using var request = new HttpRequestMessage(new HttpMethod(method), path.StartsWith('/') ? path : "/api/v1/" + path);
        if (body is not null)
            request.Content = JsonContent.Create(body);
        if (token is not null)
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (key is not null)
            request.Headers.Add("Idempotency-Key", key);
        using var response = await client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True((int)response.StatusCode == status, $"{method} {path}: expected {status}, got {(int)response.StatusCode}. {text}");
        return JsonNode.Parse(text)!;
    }
    private async Task<string> Token(string name = "admin") => (await Send("POST", "auth/login", new { email = name + "@toir-prof.ru", password = "toir2027" }))["data"]!["accessToken"]!.GetValue<string>();
    private async Task<DbLease> Db() => await DbLease.Open(server.Source);
    private async Task<JsonNode> Create(string token, string equipment = "EQ-001", int offset = 1, string priority = "high", string? key = null)
    {
        var start = DateTime.UtcNow.AddDays(offset);
        var result = await Send("POST", "work-orders", new
        {
            equipmentId = equipment,
            type = "emergency",
            priority,
            description = "Требуется ремонт оборудования",
            reason = "Износ",
            plannedStart = start,
            plannedEnd = start.AddHours(2)
        }, 201, token, key);
        return result["data"]!;
    }
    private async Task<string> Running(string token, string eq = "EQ-001", string brigade = "BR-1", int offset = 1)
    {
        var w = await Create(token, eq, offset);
        var id = w["id"]!.GetValue<string>();
        await Send("POST", $"work-orders/{id}/assign", new
        {
            brigadeId = brigade
        }, token: token);
        await Send("POST", $"work-orders/{id}/start", token: token);
        return id;
    }
    [Fact]
    public async Task LoginAndAlias()
    {
        var token = await Token();
        var me = await Send("GET", "/api/auth/me", token: token);
        Assert.Equal("Администратор системы", me["data"]!["fullName"]!.GetValue<string>());
        Assert.DoesNotContain("password", me.ToJsonString(), StringComparison.OrdinalIgnoreCase);
    }
    [Fact]
    public async Task BadLoginAndBlocked()
    {
        await using var db = await Db();
        await db.Value.Query("UPDATE users SET active=false WHERE id='US-6'");
        await Send("POST", "auth/login", new
        {
            email = "ivanov@toir-prof.ru",
            password = "toir2027"
        }, 403);
        await Send("POST", "auth/login", new
        {
            email = "ivanov@toir-prof.ru",
            password = "incorrect"
        }, 401);
    }
    [Fact]
    public async Task MissingTokenAndValidation()
    {
        var r = await Send("GET", "equipment", status: 401);
        Assert.Null(r["data"]);
        var token = await Token();
        await Send("POST", "work-orders", new
        {
            equipmentId = "EQ-001"
        }, 400, token);
    }
    [Fact]
    public async Task RefreshRotationAndLogout()
    {
        var login = (await Send("POST", "auth/login", new
        {
            email = "admin@toir-prof.ru",
            password = "toir2027"
        }))["data"]!;
        var refresh = login["refreshToken"]!.GetValue<string>();
        var next = await Send("POST", "auth/refresh", new
        {
            refreshToken = refresh
        });
        await Send("POST", "auth/refresh", new
        {
            refreshToken = refresh
        }, 401);
        await Send("POST", "auth/refresh", new
        {
            refreshToken = login["accessToken"]!.GetValue<string>()
        }, 401);
        var token = next["data"]!["accessToken"]!.GetValue<string>();
        await Send("POST", "auth/logout", token: token);
        await Send("GET", "auth/me", status: 401, token: token);
        await Send("POST", "auth/logout");
    }
    [Theory]
    [InlineData("ivanov", 5)]
    [InlineData("petrov", 5)]
    [InlineData("sidorov", 5)]
    [InlineData("admin", 15)]
    public async Task EquipmentScope(string user, int count)
    {
        var token = await Token(user);
        var result = await Send("GET", "equipment", token: token);
        Assert.Equal(count, result["data"]!["total"]!.GetValue<int>());
        Assert.NotNull(result["data"]!["pageSize"]);
        if (user == "ivanov")
            await Send("GET", "equipment/EQ-006", status: 404, token: token);
    }
    [Fact]
    public async Task BrigadeScopeAndPrivacy()
    {
        var admin = await Token();
        var a = (await Create(admin))["id"]!.GetValue<string>();
        var b = (await Create(admin, "EQ-006"))["id"]!.GetValue<string>();
        await Send("POST", $"work-orders/{a}/assign", new
        {
            brigadeId = "BR-1"
        }, token: admin);
        await Send("POST", $"work-orders/{b}/assign", new
        {
            brigadeId = "BR-2"
        }, token: admin);
        var token = await Token("kuznetsov");
        await Send("GET", $"work-orders/{b}", status: 404, token: token);
        var rows = (await Send("GET", "work-orders", token: token))["data"]!["items"]!.AsArray();
        Assert.All(rows, w => Assert.Equal("BR-1", w!["brigadeId"]!.GetValue<string>()));
        await Send("GET", "users", status: 403, token: token);
        Assert.Empty((await Send("GET", "search?q=admin", token: token))["data"]!["users"]!.AsArray());
    }
    [Fact]
    public async Task ManagerReadOnly()
    {
        await Send("POST", "work-orders", new
        {
            equipmentId = "EQ-001",
            type = "current",
            priority = "low",
            description = "Проверка"
        }, 403, await Token("egorov"));
    }
    [Fact]
    public async Task RepairLifecycleAndStock()
    {
        var t = await Token("ivanov");
        var id = await Running(t);
        await Send("POST", $"work-orders/{id}/cancel", new
        {
            reason = "Отмена"
        }, 409, t);
        await Send("POST", $"work-orders/{id}/await-parts", new
        {
            reason = "Нужен ремень"
        }, token: t);
        await Send("POST", $"work-orders/{id}/start", token: t);
        var body = new
        {
            report = "Ремень заменён",
            materials = new[] { new { materialId = "M-004", quantity = 1 }, new { materialId = "M-004", quantity = 1 } }
        };
        await Send("POST", $"work-orders/{id}/complete", body, token: t);
        await Send("POST", $"work-orders/{id}/complete", body, 409, t);
        var detail = (await Send("GET", $"work-orders/{id}", token: t))["data"]!;
        Assert.Equal(2m, detail["materials"]![0]!["quantity"]!.GetValue<decimal>());
        Assert.Equal(1200m, detail["materials"]![0]!["priceAtWriteOff"]!.GetValue<decimal>());
        Assert.True(detail["timeline"]!.AsArray().Count >= 5);
        await Send("POST", $"work-orders/{id}/close", token: t);
        await using var db = await Db();
        Assert.Equal(8, (await db.Value.One("SELECT quantity FROM materials WHERE id='M-004'"))!.Num("quantity"));
        Assert.Equal("active", (await db.Value.One("SELECT status FROM equipment WHERE id='EQ-001'"))!.Str("status"));
    }
    [Fact]
    public async Task CompleteAtomicRollback()
    {
        var t = await Token();
        var id = await Running(t);
        await Send("POST", $"work-orders/{id}/complete", new
        {
            report = "Ремонт",
            materials = new[] { new { materialId = "M-001", quantity = 2 }, new { materialId = "M-005", quantity = 9999 } }
        }, 409, t);
        await using var db = await Db();
        Assert.Equal(200, (await db.Value.One("SELECT quantity FROM materials WHERE id='M-001'"))!.Num("quantity"));
        Assert.Equal("in_progress", (await db.Value.One("SELECT status FROM work_orders WHERE id=$1", id))!.Str("status"));
        Assert.Equal(0, (await db.Value.One("SELECT count(*) n FROM material_usages WHERE work_order_id=$1", id))!.Num("n"));
    }
    [Fact]
    public async Task EngineerCannotWriteOff()
    {
        var id = await Running(await Token());
        await Send("POST", $"work-orders/{id}/materials", new
        {
            materialId = "M-001",
            quantity = 1
        }, 403, await Token("belov"));
    }
    [Fact]
    public async Task IdempotentCreateAndComplete()
    {
        var t = await Token();
        var body = new
        {
            equipmentId = "EQ-001",
            type = "current",
            priority = "low",
            description = "Проверка"
        };
        var a = await Send("POST", "work-orders", body, 201, t, "create-once");
        var b = await Send("POST", "work-orders", body, 201, t, "create-once");
        Assert.Equal(a["data"]!["id"]!.ToString(), b["data"]!["id"]!.ToString());
        await Send("POST", "work-orders", new
        {
            equipmentId = "EQ-001",
            type = "current",
            priority = "high",
            description = "Иное"
        }, 409, t, "create-once");
        var id = await Running(t, "EQ-002", offset: 3);
        var done = new
        {
            report = "Готово",
            materials = new[] { new { materialId = "M-001", quantity = 5 } }
        };
        await Send("POST", $"work-orders/{id}/complete", done, token: t, key: "complete-once");
        await Send("POST", $"work-orders/{id}/complete", done, token: t, key: "complete-once");
        await using var db = await Db();
        Assert.Equal(195, (await db.Value.One("SELECT quantity FROM materials WHERE id='M-001'"))!.Num("quantity"));
    }
    [Fact]
    public async Task BrigadeOverlapAndWrongWorkshop()
    {
        var t = await Token();
        var a = (await Create(t))["id"]!.ToString();
        var b = (await Create(t, "EQ-002"))["id"]!.ToString();
        var c = (await Create(t, "EQ-006"))["id"]!.ToString();
        await Send("POST", $"work-orders/{a}/assign", new
        {
            brigadeId = "BR-1"
        }, token: t);
        await Send("POST", $"work-orders/{b}/assign", new
        {
            brigadeId = "BR-1"
        }, 409, t);
        await Send("POST", $"work-orders/{c}/assign", new
        {
            brigadeId = "BR-1"
        }, 409, t);
    }
    [Fact]
    public async Task ConcurrentLastMaterial()
    {
        var t = await Token();
        var a = await Running(t);
        var b = await Running(t, "EQ-006", "BR-2", 2);
        await using (var db = await Db())
            await db.Value.Query("UPDATE materials SET quantity=1 WHERE id='M-005'");
        async Task<int> Complete(string id)
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/work-orders/{id}/complete") { Content = JsonContent.Create(new { report = "Готово", materials = new[] { new { materialId = "M-005", quantity = 1 } } }) };
            req.Headers.Authorization = new("Bearer", t);
            using var r = await client.SendAsync(req);
            return (int)r.StatusCode;
        }
        var codes = await Task.WhenAll(Complete(a), Complete(b));
        Assert.Equal([200, 409], codes.Order().ToArray());
        await using var check = await Db();
        Assert.Equal(0, (await check.Value.One("SELECT quantity FROM materials WHERE id='M-005'"))!.Num("quantity"));
    }
    [Fact]
    public async Task ScheduleWorkflow()
    {
        var t = await Token("ivanov");
        var detail = await Send("GET", "maintenance-schedule/SCH-005", token: t);
        Assert.Equal("EQ-001", detail["data"]!["equipmentId"]!.GetValue<string>());
        Assert.Equal("TO-1", detail["data"]!["maintenanceTypeId"]!.GetValue<string>());
        await Send("GET", "maintenance-schedule/SCH-003", status: 404, token: t);
        await Send("POST", "maintenance-schedule/SCH-003/create-request", status: 404, token: t);
        var r = await Send("POST", "maintenance-schedule/SCH-005/create-request", status: 201, token: t);
        var id = r["data"]!["id"]!.ToString();
        await Send("POST", "maintenance-schedule/SCH-005/create-request", status: 409, token: t);
        await Send("POST", $"work-orders/{id}/start", token: t);
        await Send("POST", $"work-orders/{id}/complete", new
        {
            report = "ТО выполнено"
        }, token: t);
        await Send("POST", $"work-orders/{id}/close", token: t);
        await using var db = await Db();
        Assert.Equal("completed", (await db.Value.One("SELECT status FROM schedules WHERE id='SCH-005'"))!.Str("status"));
        Assert.NotNull((await db.Value.One("SELECT next_maintenance_date('EQ-001','TO-1') d"))!["d"]);
    }
    [Theory]
    [InlineData("pdf")]
    [InlineData("csv")]
    [InlineData("xlsx")]
    public async Task RealExportsAndExpiry(string format)
    {
        var t = await Token();
        var result = (await Send("POST", "export/report", new
        {
            type = "requests",
            format
        }, 201, t))["data"]!;
        using var r = await client.GetAsync(result["url"]!.ToString());
        var bytes = await r.Content.ReadAsByteArrayAsync();
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal(bytes.Length, result["size"]!.GetValue<int>());
        Assert.Equal("attachment", r.Content.Headers.ContentDisposition!.DispositionType);
        if (format == "pdf")
            Assert.StartsWith("%PDF-", Encoding.ASCII.GetString(bytes[..8]));
        if (format == "csv")
            Assert.Equal([0xef, 0xbb, 0xbf], bytes[..3].Select(b => (int)b).ToArray());
        if (format == "xlsx")
        {
            using var wb = new XLWorkbook(new MemoryStream(bytes));
            Assert.True(wb.Worksheets.First().LastRowUsed()!.RowNumber() >= 2);
        }
        await using (var db = await Db())
            await db.Value.Query("UPDATE export_files SET expires_at=now()-interval '1 second'");
        await Send("GET", result["url"]!.ToString(), status: 404);
    }
    [Fact]
    public async Task ImportAtomicAndValidCsv()
    {
        var t = await Token();
        using var wb = new XLWorkbook();
        var ws = wb.AddWorksheet("Материалы");
        var names = new[] { "name", "unit", "quantity", "minQuantity", "price", "code" };
        for (var i = 0; i < names.Length; i++)
            ws.Cell(1, i + 1).Value = names[i];
        ws.Cell(2, 1).Value = "Новый фильтр";
        ws.Cell(2, 2).Value = "шт";
        ws.Cell(2, 3).Value = 3;
        ws.Cell(2, 4).Value = 5;
        ws.Cell(2, 5).Value = 20;
        ws.Cell(2, 6).Value = "NEW-MAT";
        ws.Cell(3, 1).Value = "Ошибка";
        ws.Cell(3, 2).Value = "шт";
        ws.Cell(3, 3).Value = -1;
        ws.Cell(3, 4).Value = 5;
        ws.Cell(3, 5).Value = 20;
        ws.Cell(3, 6).Value = "BAD-MAT";
        using var stream = new MemoryStream();
        wb.SaveAs(stream);
        await Upload(t, "materials.xlsx", stream.ToArray(), 400);
        await using (var db = await Db())
            Assert.Equal(0, (await db.Value.One("SELECT count(*) n FROM materials WHERE code='NEW-MAT'"))!.Num("n"));
        await Upload(t, "m.csv", Encoding.UTF8.GetBytes("name;unit;quantity;minQuantity;price;code\r\nНовый фильтр;шт;3;5;20;NEW-MAT\r\n"), 200);
    }
    private async Task Upload(string token, string name, byte[] content, int status)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(content), "file", name);
        using var req = new HttpRequestMessage(HttpMethod.Post, "/api/v1/import/materials") { Content = form };
        req.Headers.Authorization = new("Bearer", token);
        using var response = await client.SendAsync(req);
        Assert.True((int)response.StatusCode == status, await response.Content.ReadAsStringAsync());
    }
    [Theory]
    [InlineData("dashboard")]
    [InlineData("dashboard/violations")]
    [InlineData("analytics/dashboard")]
    [InlineData("analytics/requests-by-status")]
    [InlineData("analytics/requests-slices")]
    [InlineData("analytics/downtime")]
    [InlineData("analytics/downtime/EQ-002")]
    [InlineData("analytics/materials")]
    [InlineData("analytics/schedule-completion")]
    [InlineData("analytics/brigades")]
    [InlineData("maintenance-schedule/upcoming")]
    [InlineData("maintenance-schedule/overdue")]
    [InlineData("brigades")]
    [InlineData("workshops")]
    [InlineData("notifications")]
    [InlineData("audit")]
    public async Task ReadEndpoints(string path)
    {
        await Send("GET", path, token: await Token());
    }
    [Fact]
    public async Task NotificationsPrivateAndDeduplicated()
    {
        await using (var db = await Db())
            await db.Value.Query("UPDATE materials SET quantity=1 WHERE id='M-004'");
        await Housekeeping.Tick(server.Source);
        await Housekeeping.Tick(server.Source);
        var t = await Token("ivanov");
        var list = (await Send("GET", "notifications", token: t))["data"]!.AsArray();
        Assert.Single(list, x => x!["type"]!.ToString() == "material" && x["body"]!.ToString().Contains("Ремень"));
        await Send("POST", "notifications/" + list[0]!["id"] + "/read", status: 404, token: await Token("petrov"));
    }
    [Fact]
    public async Task DatabaseRulesAndStoredReport()
    {
        await using var lease = await Db();
        var db = lease.Value;
        await Assert.ThrowsAsync<PostgresException>(() => db.Query("UPDATE equipment SET started_on=CURRENT_DATE+1 WHERE id='EQ-001'"));
        await db.Query("UPDATE equipment SET status='decommissioned' WHERE id='EQ-004'");
        await Assert.ThrowsAsync<PostgresException>(() => db.Query("UPDATE equipment SET status='active' WHERE id='EQ-004'"));
        Assert.Equal(3, (await db.One("SELECT equipment_downtime_hours('EQ-002',now()-interval '30 days',now()) n"))!.Num("n"));
        var r = await db.One("CALL workshop_report('WS-1',now()-interval '30 days',now(),NULL)");
        Assert.Equal(5, JsonNode.Parse(r!.Str("result"))!["equipment_count"]!.GetValue<int>());
        await Assert.ThrowsAsync<PostgresException>(() => db.Query("UPDATE work_orders SET actual_end=actual_start-interval '1 second' WHERE id='DEMO-CLOSED-1'"));
    }
    [Fact]
    public async Task LowStockAndHistoricPrice()
    {
        var t = await Token();
        var id = await Running(t);
        await using (var db = await Db())
            await db.Value.Query("UPDATE materials SET quantity=2,min_quantity=5 WHERE id='M-004'");
        await Send("POST", $"work-orders/{id}/complete", new
        {
            report = "Готово",
            materials = new[] { new { materialId = "M-004", quantity = 1 } }
        }, token: t);
        await using var check = await Db();
        await check.Value.Query("UPDATE materials SET price=9999 WHERE id='M-004'");
        Assert.Equal(1200, (await check.Value.One("SELECT unit_price FROM material_usages WHERE work_order_id=$1", id))!.Num("unit_price"));
    }
    [Fact]
    public async Task CatalogMutations()
    {
        var t = await Token();
        var b = new
        {
            name = "Новый станок",
            model = "Н-1",
            workshopId = "WS-1",
            commissioningDate = "2020-01-01",
            inventoryNumber = "NEW-EQ"
        };
        var id = (await Send("POST", "equipment", b, 201, t))["data"]!["id"]!.ToString();
        await Send("POST", "equipment", b, 409, t);
        await Send("PUT", "equipment/" + id, new
        {
            manufacturer = "Завод"
        }, token: t);
        await Send("DELETE", "equipment/" + id, token: t);
        await Send("GET", "equipment/" + id, status: 404, token: t);
        var mt = (await Send("POST", "maintenance-types", new
        {
            name = "Осмотр по факту",
            periodicityDays = 0,
            durationHours = 2
        }, 201, t))["data"]!["id"]!.ToString();
        await Send("PUT", "maintenance-types/" + mt, new
        {
            durationHours = 3
        }, token: t);
        var type = await Send("GET", "maintenance-types/" + mt, token: t);
        Assert.Equal("Осмотр по факту", type["data"]!["name"]!.GetValue<string>());
        Assert.Equal(3m, type["data"]!["durationHours"]!.GetValue<decimal>());
        await Send("GET", "maintenance-types/UNKNOWN", status: 404, token: t);
        await Send("DELETE", "maintenance-types/" + mt, token: t);
        await Send("DELETE", "maintenance-types/TO-1", status: 409, token: t);
        var mat = (await Send("POST", "materials", new
        {
            name = "Фильтр новый",
            unit = "шт",
            quantity = 3,
            minQuantity = 5,
            price = 20
        }, 201, t))["data"]!["id"]!.ToString();
        await Send("PUT", "materials/" + mat, new
        {
            price = 25
        }, token: t);
    }
    [Fact]
    public async Task UserManagement()
    {
        var t = await Token();
        await Send("PUT", "users/US-1", new
        {
            isActive = false
        }, 409, t);
        var id = (await Send("POST", "users", new
        {
            email = "new@toir-prof.ru",
            password = "classroom2027",
            fullName = "Новый инженер",
            role = "engineer"
        }, 201, t))["data"]!["id"]!.ToString();
        await Send("PUT", "users/" + id, new
        {
            isActive = false
        }, token: t);
        await Send("POST", "auth/login", new
        {
            email = "new@toir-prof.ru",
            password = "classroom2027"
        }, 403);
        await Send("PUT", "users/" + id, new
        {
            role = "master"
        }, 400, t);
        await Send("PUT", "users/" + id, new { phone = "invalid-phone" }, 400, t);
    }
    [Fact]
    public async Task SortingAndBadDates()
    {
        var t = await Token();
        var a = await Create(t, priority: "critical");
        await Create(t, "EQ-002", priority: "low");
        var rows = (await Send("GET", "work-orders?sort=priority_desc&status=created,assigned&pageSize=200", token: t))["data"]!["items"]!;
        Assert.Equal(a["id"]!.ToString(), rows[0]!["id"]!.ToString());
        Assert.Equal(2, (await Send("GET", "equipment?status=repair,idle&workshopIds=WS-1,WS-2", token: t))["data"]!["total"]!.GetValue<int>());
        await Send("GET", "analytics/materials?from=2027-02-30", status: 400, token: t);
        await Send("GET", "work-orders?pageSize=201", status: 400, token: t);
    }
    [Fact]
    public async Task UnknownMaterialRollsBack()
    {
        var t = await Token();
        var id = await Running(t);
        await Send("POST", $"work-orders/{id}/complete", new
        {
            report = "Готово",
            materials = new[] { new { materialId = "UNKNOWN", quantity = 1 } }
        }, 400, t);
        Assert.Equal("in_progress", (await Send("GET", $"work-orders/{id}", token: t))["data"]!["workOrder"]!["status"]!.ToString());
    }
    [Fact]
    public async Task CancellationTriggerAndAuditRedaction()
    {
        var t = await Token();
        var id = await Running(t);
        await using var db = await Db();
        await Assert.ThrowsAsync<PostgresException>(() => db.Value.Query("UPDATE work_orders SET status='cancelled' WHERE id=$1", id));
        var row = await db.Value.One("SELECT new_data FROM audit_log WHERE entity='users' LIMIT 1");
        Assert.DoesNotContain("password_hash", row!.Str("new_data"));
    }
    [Fact]
    public async Task ExportScopeAndProcedure()
    {
        var t = await Token("ivanov");
        await Send("POST", "export/report", new
        {
            type = "workshop",
            format = "csv",
            workshopId = "WS-2"
        }, 403, t);
        await Send("POST", "export/report", new
        {
            type = "workshop",
            format = "csv",
            workshopId = "WS-1"
        }, 201, t);
    }
    [Fact]
    public async Task IntegrationStubAndSpec()
    {
        await Send("POST", "integrations/1c/sync", token: await Token("belov"));
        using var response = await client.GetAsync("/openapi.json");
        var spec = JsonNode.Parse(await response.Content.ReadAsStringAsync())!;
        Assert.NotNull(spec["paths"]!["/api/v1/maintenance-schedule/{item_id}/create-request"]);
    }
    [Fact]
    public async Task CompatiblePythonArgon2Format()
    {
        var hash = await Security.HashPassword("toir2027");
        Assert.StartsWith("$argon2id$v=19$m=65536,t=3,p=4$", hash);
        Assert.True(await Security.VerifyPassword("toir2027", hash));
        Assert.False(await Security.VerifyPassword("wrong", hash));
    }
    [Fact]
    public async Task RateLimitCorsAndPreflight()
    {
        var token = await Token();
        Environment.SetEnvironmentVariable("RATE_LIMIT", "1");
        try
        {
            using var otherFactory = new WebApplicationFactory<Program>();
            using var other = otherFactory.CreateClient();
            async Task<HttpResponseMessage> Get()
            {
                var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/equipment");
                request.Headers.Authorization = new("Bearer", token);
                request.Headers.Add("Origin", "http://localhost:5173");
                return await other.SendAsync(request);
            }
            using var first = await Get();
            using var second = await Get();
            Assert.Equal(HttpStatusCode.OK, first.StatusCode);
            Assert.Equal(HttpStatusCode.TooManyRequests, second.StatusCode);
            Assert.NotNull(second.Headers.RetryAfter);
            Assert.Equal("http://localhost:5173", second.Headers.GetValues("Access-Control-Allow-Origin").Single());
            using var preflight = new HttpRequestMessage(HttpMethod.Options, "/api/v1/work-orders");
            preflight.Headers.Add("Origin", "http://localhost:5173");
            preflight.Headers.Add("Access-Control-Request-Method", "POST");
            preflight.Headers.Add("Access-Control-Request-Headers", "authorization,content-type,idempotency-key");
            using var result = await other.SendAsync(preflight);
            Assert.Equal(HttpStatusCode.NoContent, result.StatusCode);
        }
        finally { Environment.SetEnvironmentVariable("RATE_LIMIT", "10000"); }
    }
    [Fact]
    public async Task DesktopWorkshopBrigadeAndLeader()
    {
        var admin = await Token();
        var workshop = (await Send("POST", "workshops", new { code = "WS-9", name = "Цех №9" }, 201, admin))["data"]!;
        var workshopId = workshop["id"]!.GetValue<string>();
        Assert.Equal("WS-9", workshop["shortName"]!.GetValue<string>());
        Assert.Equal("Цех №9", workshop["name"]!.GetValue<string>());

        var brigade = (await Send("POST", "brigades", new
        {
            code = "BR-9",
            name = "Бригада №9",
            specialization = "Механики",
            workshopId,
            isActive = true
        }, 201, admin))["data"]!;
        var brigadeId = brigade["id"]!.GetValue<string>();
        Assert.Equal(workshopId, brigade["workshopId"]!.GetValue<string>());

        await Send("PUT", $"brigades/{brigadeId}/leader", new { leaderId = "US-9" }, 400, admin);
        await using (var db = await Db())
            await db.Value.Query("UPDATE users SET brigade_id=$1 WHERE id='US-9'", brigadeId);
        var updated = (await Send("PUT", $"brigades/{brigadeId}/leader", new { leaderId = "US-9" }, token: admin))["data"]!;
        Assert.Equal("US-9", updated["leaderId"]!.GetValue<string>());
        Assert.Contains(updated["members"]!.AsArray(), x => x!["id"]!.GetValue<string>() == "US-9");

        var cleared = (await Send("PUT", $"brigades/{brigadeId}/leader", new { leaderId = (string?)null }, token: admin))["data"]!;
        Assert.Null(cleared["leaderId"]);

        var master = await Token("ivanov");
        await Send("POST", "workshops", new { code = "WS-10", name = "Цех №10" }, 403, master);
        await Send("POST", "brigades", new
        {
            code = "BR-10",
            name = "Бригада №10",
            specialization = "Механики",
            workshopId = "WS-2"
        }, 403, master);
        await Send("POST", "brigades", new
        {
            code = "BR-11",
            name = "Бригада №11",
            specialization = "Механики",
            workshopId = "WS-1"
        }, 201, master);
    }

    [Fact]
    public async Task EquipmentDocumentsCrud()
    {
        var admin = await Token();
        var initial = (await Send("GET", "equipment/EQ-001/documents", token: admin))["data"]!.AsArray();
        var passport = Assert.Single(initial);
        Assert.Equal("passport-EQ-001", passport!["id"]!.GetValue<string>());
        Assert.Equal("Паспорт оборудования", passport["title"]!.GetValue<string>());
        Assert.Contains("Инвентарный номер", passport["body"]!.GetValue<string>());

        var created = (await Send("POST", "equipment/EQ-001/documents", new
        {
            title = "Регламент обслуживания",
            body = "Проверять состояние подшипников ежемесячно"
        }, 201, admin))["data"]!;
        Assert.Equal("Регламент обслуживания", created["title"]!.GetValue<string>());
        Assert.Null(created["url"]);

        var list = (await Send("GET", "equipment/EQ-001/documents", token: admin))["data"]!.AsArray();
        Assert.Equal(2, list.Count);
        Assert.Equal("passport-EQ-001", list[0]!["id"]!.GetValue<string>());
        var document = list[1]!;
        Assert.Equal(created["id"]!.GetValue<string>(), document["id"]!.GetValue<string>());

        await Send("GET", "equipment/EQ-001/documents", status: 404, token: await Token("kuznetsov"));
        await Send("POST", "equipment/EQ-001/documents", new { title = "x", body = "y" }, 403, await Token("egorov"));
    }

    [Fact]
    public async Task WorkOrderPhotosListAndFile()
    {
        var admin = await Token();
        var order = await Create(admin);
        var orderId = order["id"]!.GetValue<string>();
        var content = new byte[] { 1, 2, 3, 4, 5 };
        await using (var db = await Db())
            await db.Value.Query(
                "INSERT INTO work_order_photos(order_id,actor_id,operation_id,kind,file_name,mime_type,content,content_hash) VALUES($1,'US-1','op-desktop','before','defect.png','image/png',$2,'test-hash')",
                orderId, content);

        var photos = (await Send("GET", $"work-orders/{orderId}/photos", token: admin))["data"]!.AsArray();
        var photo = Assert.Single(photos);
        Assert.Equal("defect.png", photo!["fileName"]!.GetValue<string>());
        Assert.Equal("before", photo["kind"]!.GetValue<string>());
        var photoId = photo["id"]!.GetValue<string>();

        using var request = new HttpRequestMessage(HttpMethod.Get, $"/api/v1/work-orders/{orderId}/photos/{photoId}/file");
        request.Headers.Authorization = new("Bearer", admin);
        using var response = await client.SendAsync(request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("image/png", response.Content.Headers.ContentType!.MediaType);
        Assert.Equal(content, await response.Content.ReadAsByteArrayAsync());

        await Send("GET", $"work-orders/{orderId}/photos", status: 404, token: await Token("kuznetsov"));
    }

    private const string PngSample = "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAE0lEQVR4nGOUs4ligAEmOAsvBwAj8AC8M1fq5gAAAABJRU5ErkJggg==";
    private const string JpegSample = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDzWiiivSOA/9k=";

    private async Task<JsonNode> UploadPhoto(string orderId, byte[] content, string kind, string fileName, string token,
        string? operationId = null, int status = 201)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(content);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(file, "file", fileName);
        form.Add(new StringContent(kind), "kind");
        if (operationId is not null)
            form.Add(new StringContent(operationId), "operationId");
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/work-orders/{orderId}/photos") { Content = form };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var response = await client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True((int)response.StatusCode == status, text);
        return JsonNode.Parse(text)!;
    }

    [Fact]
    public async Task WorkOrderPhotoUpload()
    {
        var png = Convert.FromBase64String(PngSample);
        var jpeg = Convert.FromBase64String(JpegSample);
        var admin = await Token();
        var order = await Create(admin);
        var orderId = order["id"]!.GetValue<string>();

        // В статусе created снимки ещё недоступны.
        await UploadPhoto(orderId, png, "before", "defect.png", admin, "op-1", 409);

        await Send("POST", $"work-orders/{orderId}/assign", new { brigadeId = "BR-1" }, token: admin);
        var created = (await UploadPhoto(orderId, png, "before", "defect.png", admin, "op-1"))["data"]!;
        Assert.Equal("before", created["kind"]!.GetValue<string>());
        Assert.Equal("image/png", created["mimeType"]!.GetValue<string>());
        Assert.Equal("defect.png", created["fileName"]!.GetValue<string>());
        var photoId = created["id"]!.GetValue<string>();

        // Повтор с тем же operationId и тем же содержимым возвращает тот же снимок.
        var duplicate = (await UploadPhoto(orderId, png, "before", "defect.png", admin, "op-1"))["data"]!;
        Assert.Equal(photoId, duplicate["id"]!.GetValue<string>());

        // Тот же operationId с другим содержимым — конфликт.
        await UploadPhoto(orderId, jpeg, "before", "other.jpg", admin, "op-1", 409);
        // Не изображение и слишком большой файл отклоняются.
        await UploadPhoto(orderId, Encoding.UTF8.GetBytes("not an image"), "before", "x.png", admin, "op-2", 400);
        var huge = new byte[5 * 1024 * 1024 + 1];
        png.CopyTo(huge, 0);
        await UploadPhoto(orderId, huge, "before", "huge.png", admin, "op-3", 400);
        // Фото «после» до начала работ недоступно.
        await UploadPhoto(orderId, png, "after", "after.png", admin, "op-4", 409);

        await Send("POST", $"work-orders/{orderId}/start", token: admin);
        var after = (await UploadPhoto(orderId, jpeg, "after", "after.jpg", admin, "op-4"))["data"]!;
        Assert.Equal("after", after["kind"]!.GetValue<string>());
        Assert.Equal("image/jpeg", after["mimeType"]!.GetValue<string>());

        var photos = (await Send("GET", $"work-orders/{orderId}/photos", token: admin))["data"]!.AsArray();
        Assert.Equal(2, photos.Count);

        using var fileRequest = new HttpRequestMessage(HttpMethod.Get, $"/api/v1/work-orders/{orderId}/photos/{photoId}/file");
        fileRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", admin);
        using var fileResponse = await client.SendAsync(fileRequest);
        Assert.Equal(HttpStatusCode.OK, fileResponse.StatusCode);
        Assert.Equal("image/png", fileResponse.Content.Headers.ContentType!.MediaType);
        Assert.Equal(png, await fileResponse.Content.ReadAsByteArrayAsync());

        // Бригадир BR-1 может приложить фото, рядовой член бригады — нет.
        await UploadPhoto(orderId, png, "after", "leader.png", await Token("kuznetsov"), "op-5");
        await UploadPhoto(orderId, png, "after", "member.png", await Token("volkov"), "op-6", 403);
    }

    [Fact]
    public async Task AllContractOperationsRegistered()
    {
        using var response = await client.GetAsync("/openapi.json");
        var spec = JsonNode.Parse(await response.Content.ReadAsStringAsync())!;
        var source = server.Factory.Services.GetRequiredService<Microsoft.AspNetCore.Routing.EndpointDataSource>();
        var registered = source.Endpoints.Select(e => e.Metadata.GetMetadata<ApiRoute>()).Where(e => e is not null).Select(e => (e!.Method, e.Path)).ToHashSet();
        static string Normalize(string s) => System.Text.RegularExpressions.Regex.Replace(s, @"\{[^}]+\}", "{}");
        foreach (var (path, item) in spec["paths"]!.AsObject())
            if (path.StartsWith("/api/v1"))
            foreach (var (method, _) in item!.AsObject())
                if (new[] { "get", "post", "put", "delete", "patch" }.Contains(method))
                    Assert.Contains(registered, x => x.Method == method.ToUpperInvariant() && Normalize(x.Path) == Normalize(path[7..]));
        Assert.Equal(72, registered.Count);
    }
}

public sealed class DbLease(NpgsqlConnection connection) : IAsyncDisposable
{
    public Db Value { get; } = new(connection);
    public static async Task<DbLease> Open(NpgsqlDataSource source) => new(await source.OpenConnectionAsync());
    public ValueTask DisposeAsync() => connection.DisposeAsync();
}
