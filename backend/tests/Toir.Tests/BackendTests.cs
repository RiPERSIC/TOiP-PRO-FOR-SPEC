using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using ClosedXML.Excel;
using Microsoft.AspNetCore.Http;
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

public sealed partial class BackendTests(Server server) : IClassFixture<Server>, IAsyncLifetime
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
        Assert.Equal("assigned", (await Send("GET", "maintenance-schedule/SCH-005", token: t))["data"]!["status"]!.GetValue<string>());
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
        await Upload(t, "equipment.csv", Encoding.UTF8.GetBytes("name;model;workshopId;commissioningDate;runningHours;inventoryNumber\r\nИмпортный станок;IMP-1;WS-1;2025-01-01;123.45;IMP-001\r\n"), 200, "equipment");
        await using (var db = await Db())
            Assert.Equal(123.45m, (await db.Value.One("SELECT running_hours FROM equipment WHERE inventory_number='IMP-001'"))!.Num("running_hours"));
    }
    private async Task Upload(string token, string name, byte[] content, int status, string entity = "materials")
    {
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(content), "file", name);
        using var req = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/import/{entity}") { Content = form };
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
            password = "Classroom2027!",
            fullName = "Новый инженер",
            role = "engineer",
            position = "Инженер-технолог"
        }, 201, t))["data"]!["id"]!.ToString();
        await Send("PUT", "users/" + id, new
        {
            isActive = false
        }, token: t);
        await Send("POST", "auth/login", new
        {
            email = "new@toir-prof.ru",
            password = "Classroom2027!"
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
    public async Task IntegrationUnavailableIsExplicitAndSpecExists()
    {
        var old = Environment.GetEnvironmentVariable("ONEC_URL");
        Environment.SetEnvironmentVariable("ONEC_URL", "");
        try { await Send("POST", "integrations/1c/sync", status: 200, token: await Token("belov")); }
        finally { Environment.SetEnvironmentVariable("ONEC_URL", old); }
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

        await Send("GET", "equipment/EQ-006/documents", status: 404, token: await Token("kuznetsov"));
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
    private const string WebpSample = "UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoEAAQAAgA0JaACdLoB+AADsAD+8MQL/yC5YXXI1/8gP+QH/ID/+PIAAAA=";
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
        var webp = Convert.FromBase64String(WebpSample);
        var jpeg = Convert.FromBase64String(JpegSample);
        var admin = await Token();
        var order = await Create(admin);
        var orderId = order["id"]!.GetValue<string>();

        // Сжатые WebP принимаются уже при создании заявки.
        var first = (await UploadPhoto(orderId, webp, "before", "defect.webp", admin, "op-created"))["data"]!;
        Assert.Equal("image/webp", first["mimeType"]!.GetValue<string>());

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
        // Фото допускаются на любом этапе заявки.
        await UploadPhoto(orderId, png, "after", "after.png", admin, "op-4");

        await Send("POST", $"work-orders/{orderId}/start", token: admin);
        var after = (await UploadPhoto(orderId, jpeg, "after", "after.jpg", admin, "op-6"))["data"]!;
        Assert.Equal("after", after["kind"]!.GetValue<string>());
        Assert.Equal("image/jpeg", after["mimeType"]!.GetValue<string>());

        var photos = (await Send("GET", $"work-orders/{orderId}/photos", token: admin))["data"]!.AsArray();
        Assert.Equal(4, photos.Count);

        using var fileRequest = new HttpRequestMessage(HttpMethod.Get, $"/api/v1/work-orders/{orderId}/photos/{photoId}/file");
        fileRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", admin);
        using var fileResponse = await client.SendAsync(fileRequest);
        Assert.Equal(HttpStatusCode.OK, fileResponse.StatusCode);
        Assert.Equal("image/png", fileResponse.Content.Headers.ContentType!.MediaType);
        Assert.Equal(png, await fileResponse.Content.ReadAsByteArrayAsync());

        // Бригадир и рядовой член BR-1 могут приложить фото: роль лидера не требуется.
        await UploadPhoto(orderId, png, "after", "leader.png", await Token("kuznetsov"), "op-5");
        var member = (await UploadPhoto(orderId, png, "after", "member.png", await Token("volkov"), "op-6"))["data"]!;
        Assert.Equal("after", member["kind"]!.GetValue<string>());
    }

    [Fact]
    public async Task BrigadeCompositionAndPositions()
    {
        var admin = await Token();
        var brigades = (await Send("GET", "brigades", token: admin))["data"]!.AsArray();
        Assert.Equal(4, brigades.First(x => x!["id"]!.GetValue<string>() == "BR-1")!["members"]!.AsArray().Count);
        Assert.Equal(5, brigades.First(x => x!["id"]!.GetValue<string>() == "BR-2")!["members"]!.AsArray().Count);
        Assert.Equal(4, brigades.First(x => x!["id"]!.GetValue<string>() == "BR-3")!["members"]!.AsArray().Count);
        Assert.Equal("US-9", brigades.First(x => x!["id"]!.GetValue<string>() == "BR-1")!["leaderId"]!.GetValue<string>());

        var users = (await Send("GET", "users", token: admin))["data"]!.AsArray();
        Assert.Equal(21, users.Count);
        Assert.Equal("Главный инженер", users.First(x => x!["id"]!.GetValue<string>() == "US-2")!["position"]!.GetValue<string>());
        Assert.Equal("Начальник РМС", users.First(x => x!["id"]!.GetValue<string>() == "US-3")!["position"]!.GetValue<string>());
        Assert.Equal(13, users.Count(x => x!["role"]!.GetValue<string>() == "brigade_member"));
        Assert.All(users, x => Assert.False(string.IsNullOrWhiteSpace(x!["phone"]?.GetValue<string>())));
    }

    [Theory]
    [InlineData("Classroom")]
    [InlineData("classroom2027!")]
    [InlineData("CLASSROOM2027!")]
    [InlineData("Classroom!")]
    [InlineData("Classroom2027")]
    [InlineData("Cl@ss1")]
    public async Task WeakPasswordIsRejectedWithFieldDetails(string password)
    {
        var admin = await Token();
        var email = $"weak-{Guid.NewGuid():N}@toir-prof.ru";
        var response = await Send("POST", "users", new
        {
            email,
            password,
            fullName = "Слабый пароль",
            role = "engineer"
        }, 400, admin);
        Assert.False(string.IsNullOrWhiteSpace(response["details"]!["password"]!.GetValue<string>()));
    }

    [Fact]
    public async Task UserPositionAndStrongPasswordChange()
    {
        var admin = await Token();
        var email = $"strong-{Guid.NewGuid():N}@toir-prof.ru";
        var created = (await Send("POST", "users", new
        {
            email,
            password = "Strong#2027",
            fullName = "Сильный пароль",
            position = "Ведущий инженер",
            role = "engineer"
        }, 201, admin))["data"]!;
        var id = created["id"]!.GetValue<string>();
        Assert.Equal("Ведущий инженер", created["position"]!.GetValue<string>());

        var updated = (await Send("PUT", "users/" + id, new { position = "Главный специалист" }, token: admin))["data"]!;
        Assert.Equal("Главный специалист", updated["position"]!.GetValue<string>());
        await Send("PUT", "users/" + id, new { password = "weakpass" }, 400, admin);
        await Send("PUT", "users/" + id, new { password = "Another#2028" }, token: admin);
        var login = await Send("POST", "auth/login", new { email, password = "Another#2028" });
        Assert.NotNull(login["data"]!["accessToken"]);
    }

    [Fact]
    public async Task EquipmentHoursAndMaintenancePeriodHours()
    {
        var admin = await Token();
        var detail = (await Send("GET", "equipment/EQ-001", token: admin))["data"]!;
        Assert.True(detail["equipment"]!["runningHours"]!.GetValue<decimal>() > 0);
        var updated = (await Send("PUT", "equipment/EQ-001", new { runningHours = 1234.5m }, token: admin))["data"]!;
        Assert.Equal(1234.5m, updated["runningHours"]!.GetValue<decimal>());
        await Send("PUT", "equipment/EQ-001", new { runningHours = -1 }, 400, admin);

        var type = (await Send("GET", "maintenance-types/TO-1", token: admin))["data"]!;
        Assert.Equal(720m, type["periodHours"]!.GetValue<decimal>());
        var created = (await Send("POST", "maintenance-types", new
        {
            name = "Обслуживание по наработке",
            periodicityDays = 0,
            periodHours = 500,
            durationHours = 2
        }, 201, admin))["data"]!;
        var id = created["id"]!.GetValue<string>();
        Assert.Equal(500m, created["periodHours"]!.GetValue<decimal>());
        Assert.Equal(0, created["periodicityDays"]!.GetValue<int>());
        await Send("PUT", "maintenance-types/" + id, new { periodHours = -2 }, 400, admin);
        await using (var db = await Db())
        {
            // Наработка есть — дата рассчитывается по средней суточной загрузке.
            Assert.NotNull((await db.Value.One("SELECT next_maintenance_date('EQ-001',$1) d", id))!["d"]);
            // Без наработки дата не выдумывается.
            await db.Value.Query("UPDATE equipment SET running_hours=0 WHERE id='EQ-001'");
            Assert.Null((await db.Value.One("SELECT next_maintenance_date('EQ-001',$1) d", id))!["d"]);
        }
        await Send("DELETE", "maintenance-types/" + id, token: admin);
    }

    [Fact]
    public async Task EquipmentAndScheduleServerSorting()
    {
        var admin = await Token();
        var equipment = (await Send("GET", "equipment?sortBy=inventoryNumber&sortDir=desc&pageSize=200", token: admin))["data"]!["items"]!.AsArray();
        Assert.Equal("EQ-015", equipment[0]!["inventoryNumber"]!.GetValue<string>());
        var ascending = (await Send("GET", "equipment?sortBy=inventoryNumber&sortDir=asc&pageSize=200", token: admin))["data"]!["items"]!.AsArray();
        Assert.Equal("EQ-001", ascending[0]!["inventoryNumber"]!.GetValue<string>());
        await Send("GET", "equipment?sortBy=unknown", status: 400, token: admin);
        await Send("GET", "equipment?sortDir=sideways", status: 400, token: admin);

        var schedule = (await Send("GET", "maintenance-schedule?sortBy=plannedDate&sortDir=desc&pageSize=200", token: admin))["data"]!["items"]!.AsArray();
        Assert.Equal("2027-12-15", schedule[0]!["plannedDate"]!.GetValue<string>());
        await Send("GET", "maintenance-schedule?sortBy=unknown", status: 400, token: admin);
        await Send("GET", "maintenance-schedule?sortDir=sideways", status: 400, token: admin);
    }

    [Fact]
    public async Task BrigadeMemberCanRunWorkButCannotClose()
    {
        var admin = await Token();
        var order = await Create(admin);
        var id = order["id"]!.GetValue<string>();
        await Send("POST", $"work-orders/{id}/assign", new { brigadeId = "BR-1" }, token: admin);
        var member = await Token("volkov");
        var foreign = await Token("morozov");

        await Send("POST", $"work-orders/{id}/start", status: 404, token: foreign);
        await Send("POST", $"work-orders/{id}/start", token: member);
        await Send("POST", $"work-orders/{id}/await-parts", new { reason = "Нужен ремень" }, token: member);
        await Send("POST", $"work-orders/{id}/start", token: member);
        await Send("POST", $"work-orders/{id}/materials", new { materialId = "M-004", quantity = 1 }, 201, member);
        await Send("POST", $"work-orders/{id}/complete", new { report = "Работы выполнены членом бригады" }, token: member);
        await Send("POST", $"work-orders/{id}/close", status: 403, token: member);
        await Send("POST", $"work-orders/{id}/close", token: admin);
        var detail = (await Send("GET", $"work-orders/{id}", token: admin))["data"]!;
        var accepted = detail["timeline"]!.AsArray().Last(x => x!["status"]!.GetValue<string>() == "closed")!;
        Assert.Equal("Администратор системы", accepted["changedByName"]!.GetValue<string>());
    }

    [Fact]
    public async Task BrigadeMemberCanConfirmDescriptionEditOnlyForOwnOpenOrder()
    {
        var admin = await Token();
        var order = await Create(admin);
        var id = order["id"]!.GetValue<string>();
        await Send("POST", $"work-orders/{id}/assign", new { brigadeId = "BR-1" }, token: admin);
        var member = await Token("volkov");
        var foreign = await Token("morozov");
        var original = order["description"]!.GetValue<string>();
        var edit = new { description = "Проверить привод и устранить дефект", expectedDescription = original };

        await Send("POST", $"work-orders/{id}/description", edit, status: 404, token: foreign);
        var changed = await Send("POST", $"work-orders/{id}/description", edit, token: member);
        Assert.Equal(edit.description, changed["data"]!["description"]!.GetValue<string>());
        await Send("POST", $"work-orders/{id}/description", edit, status: 409, token: member);
        await Send("POST", $"work-orders/{id}/start", token: member);
        await Send("POST", $"work-orders/{id}/complete", new { report = "Работа выполнена" }, token: member);
        await Send("POST", $"work-orders/{id}/description", new { description = "Позднее изменение", expectedDescription = edit.description }, status: 409, token: member);
    }

    [Fact]
    public async Task BrigadeMemberSeesOwnSchedules()
    {
        var member = await Token("kuznetsov");
        var own = await Send("GET", "maintenance-schedule/SCH-005", token: member);
        Assert.Equal("BR-1", own["data"]!["brigadeId"]!.GetValue<string>());
        await Send("GET", "maintenance-schedule/SCH-003", status: 404, token: member);
        var rows = (await Send("GET", "maintenance-schedule?pageSize=200", token: member))["data"]!["items"]!.AsArray();
        Assert.Contains(rows, x => x!["id"]!.GetValue<string>() == "SCH-005");
        Assert.DoesNotContain(rows, x => x!["id"]!.GetValue<string>() == "SCH-003");
        // Equipment assigned to the brigade through a schedule stays visible
        // even before any work order exists for it.
        var equipment = (await Send("GET", "equipment?pageSize=200", token: member))["data"]!["items"]!.AsArray();
        Assert.Contains(equipment, x => x!["id"]!.GetValue<string>() == "EQ-001");
        Assert.DoesNotContain(equipment, x => x!["id"]!.GetValue<string>() == "EQ-006");
        await Send("GET", "equipment/EQ-001", token: member);
        await Send("GET", "equipment/EQ-006", status: 404, token: member);
    }

    [Fact]
    public async Task AssigningWorkOrderUpdatesScheduleBrigade()
    {
        var admin = await Token();
        var schedule = (await Send("POST", "maintenance-schedule", new
        {
            equipmentId = "EQ-003",
            maintenanceTypeId = "TO-1",
            plannedDate = "2027-06-20"
        }, 201, admin))["data"]!;
        var scheduleId = schedule["id"]!.GetValue<string>();
        var order = (await Send("POST", $"maintenance-schedule/{scheduleId}/create-request", status: 201, token: admin))["data"]!;
        var orderId = order["id"]!.GetValue<string>();
        await Send("POST", $"work-orders/{orderId}/assign", new { brigadeId = "BR-1" }, token: admin);
        var updated = (await Send("GET", $"maintenance-schedule/{scheduleId}", token: admin))["data"]!;
        Assert.Equal("BR-1", updated["brigadeId"]!.GetValue<string>());
        Assert.Equal("assigned", updated["status"]!.GetValue<string>());
    }

    [Fact]
    public async Task ServerSentEventsReady()
    {
        var token = await Token();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/events");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/event-stream", response.Content.Headers.ContentType!.MediaType);
        // TestServer buffers the body until the request ends. The ready frame is
        // verified on the live Kestrel stand (curl receives it immediately); here
        // we verify the fan-out contract that feeds the stream.
        var hub = server.Factory.Services.GetRequiredService<EventHub>();
        var (subscription, reader) = hub.Subscribe();
        try
        {
            hub.Publish([new HubEvent("work_order", "self-test", "in_progress", DateTime.UtcNow)]);
            Assert.True(await reader.WaitToReadAsync().AsTask().WaitAsync(TimeSpan.FromSeconds(2)));
            Assert.True(reader.TryRead(out var item));
            Assert.Equal("work_order", item!.Type);
            Assert.Equal("self-test", item.Id);
        }
        finally
        {
            hub.Unsubscribe(subscription);
        }
    }

    [Fact]
    public async Task ServerSentEventsReadyFrameIsWrittenImmediately()
    {
        var token = await Token();
        var security = server.Factory.Services.GetRequiredService<Security>();
        var hub = server.Factory.Services.GetRequiredService<EventHub>();
        var context = new DefaultHttpContext();
        context.Request.Method = "GET";
        context.Request.Headers.Authorization = "Bearer " + token;
        using var body = new MemoryStream();
        context.Response.Body = body;
        using var abort = new CancellationTokenSource();
        context.RequestAborted = abort.Token;
        var stream = EventStream.Stream(context, security, hub, server.Source);
        var deadline = DateTime.UtcNow.AddSeconds(5);
        while (DateTime.UtcNow < deadline && body.Length == 0)
            await Task.Delay(20);
        abort.Cancel();
        await stream.WaitAsync(TimeSpan.FromSeconds(5));
        var text = Encoding.UTF8.GetString(body.ToArray());
        Assert.Equal("text/event-stream", context.Response.ContentType);
        Assert.Contains("event: ready\ndata: {\"type\":\"ready\"}\n\n", text);
    }

    [Fact]
    public async Task EventStreamReleasesDatabaseConnectionAndSubscription()
    {
        var token = await Token();
        var security = server.Factory.Services.GetRequiredService<Security>();
        var hub = new EventHub();
        var builder = new NpgsqlConnectionStringBuilder(server.Settings.ConnectionString) { MaxPoolSize = 1, Timeout = 2 };
        await using var source = NpgsqlDataSource.Create(builder.ConnectionString);
        var context = new DefaultHttpContext();
        context.Request.Method = "GET";
        // Browser EventSource cannot set Authorization, so the stream accepts a query token.
        context.Request.QueryString = new QueryString("?access_token=" + Uri.EscapeDataString(token));
        using var body = new MemoryStream();
        context.Response.Body = body;
        using var abort = new CancellationTokenSource();
        context.RequestAborted = abort.Token;
        var stream = EventStream.Stream(context, security, hub, source);
        try
        {
            var deadline = DateTime.UtcNow.AddSeconds(5);
            while (DateTime.UtcNow < deadline && body.Length == 0)
                await Task.Delay(20);
            Assert.Contains("event: ready", Encoding.UTF8.GetString(body.ToArray()));
            // The only pool slot must be free while the SSE stream is open.
            using var openTimeout = new CancellationTokenSource(TimeSpan.FromSeconds(3));
            await using var connection = await source.OpenConnectionAsync(openTimeout.Token);
            Assert.Equal(System.Data.ConnectionState.Open, connection.State);
        }
        finally
        {
            abort.Cancel();
            await stream.WaitAsync(TimeSpan.FromSeconds(5));
        }
        Assert.Equal(0, hub.SubscriberCount);
    }

    [Theory]
    [InlineData("requests")]
    [InlineData("downtime")]
    [InlineData("materials")]
    [InlineData("schedule")]
    public async Task ReportPreviewStructure(string type)
    {
        var admin = await Token();
        var data = (await Send("POST", "reports/preview", new
        {
            type,
            dateFrom = "2026-01-01",
            dateTo = "2027-12-31"
        }, token: admin))["data"]!;
        Assert.False(string.IsNullOrWhiteSpace(data["title"]!.GetValue<string>()));
        var columns = data["columns"]!.AsArray();
        Assert.NotEmpty(columns);
        Assert.All(columns, x =>
        {
            Assert.NotNull(x!["key"]);
            Assert.NotNull(x["label"]);
            Assert.NotNull(x["type"]);
        });
        Assert.IsType<JsonArray>(data["rows"]);
        var series = data["series"]!.AsArray();
        Assert.IsType<JsonArray>(data["series"]);
        Assert.NotEmpty(data["summary"]!.AsArray());
        var labels = series.Select(x => x!["label"]!.GetValue<string>()).ToArray();
        if (type == "requests")
        {
            Assert.Contains(labels, x => x.StartsWith("Статус: "));
            Assert.Contains(labels, x => x.StartsWith("Тип: "));
            Assert.Contains(labels, x => x.StartsWith("Приоритет: "));
        }
        if (type == "downtime")
            Assert.True(series.Count <= 5);
        if (type == "schedule")
        {
            Assert.Contains(labels, x => x.EndsWith(" — план"));
            Assert.Contains(labels, x => x.EndsWith(" — факт"));
        }
    }

    [Fact]
    public async Task ReportPreviewRoleScopeAndValidation()
    {
        var master = await Token("ivanov");
        await Send("POST", "reports/preview", new
        {
            type = "downtime",
            dateFrom = "2026-01-01",
            dateTo = "2027-12-31",
            workshopId = "WS-2"
        }, 403, master);
        var data = (await Send("POST", "reports/preview", new
        {
            type = "downtime",
            dateFrom = "2026-01-01",
            dateTo = "2027-12-31",
            workshopId = "WS-1"
        }, token: master))["data"]!;
        Assert.All(data["rows"]!.AsArray(), x => Assert.Equal("WS-1", x!["workshop"]!.GetValue<string>()));
        await Send("POST", "reports/preview", new
        {
            type = "downtime",
            dateFrom = "2026-01-01",
            dateTo = "2027-12-31",
            equipmentId = "EQ-006"
        }, 404, master);
        var member = await Token("volkov");
        await Send("POST", "reports/preview", new
        {
            type = "requests",
            dateFrom = "2026-01-01",
            dateTo = "2027-12-31"
        }, 403, member);
        var manager = await Token("egorov");
        await Send("POST", "reports/preview", new
        {
            type = "requests",
            dateFrom = "2026-01-01",
            dateTo = "2027-12-31"
        }, token: manager);
        await Send("POST", "/api/reports/preview", new
        {
            type = "requests",
            dateFrom = "2026-01-01",
            dateTo = "2027-12-31"
        }, token: manager);
        await Send("POST", "reports/preview", new { type = "unknown" }, 400, master);
        await Send("POST", "reports/preview", new { type = "requests", dateFrom = "2027-02-30" }, 400, master);
    }

    [Fact]
    public void HttpsSettingIsParsed()
    {
        var old = Environment.GetEnvironmentVariable("REQUIRE_HTTPS");
        try
        {
            Environment.SetEnvironmentVariable("REQUIRE_HTTPS", "true");
            Assert.True(AppSettings.Load(server.Settings.Root).RequireHttps);
            Environment.SetEnvironmentVariable("REQUIRE_HTTPS", "false");
            Assert.False(AppSettings.Load(server.Settings.Root).RequireHttps);
        }
        finally
        {
            Environment.SetEnvironmentVariable("REQUIRE_HTTPS", old);
        }
    }

    [Fact]
    public async Task HttpsRedirectWhenEnabled()
    {
        var old = Environment.GetEnvironmentVariable("REQUIRE_HTTPS");
        try
        {
            Environment.SetEnvironmentVariable("REQUIRE_HTTPS", "true");
            using var factory = new WebApplicationFactory<Program>();
            using var https = factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
            using var response = await https.GetAsync("/health");
            Assert.Equal(HttpStatusCode.TemporaryRedirect, response.StatusCode);
            Assert.Equal("https", response.Headers.Location!.Scheme);
            Assert.Equal(443, response.Headers.Location.Port);
        }
        finally
        {
            Environment.SetEnvironmentVariable("REQUIRE_HTTPS", old);
        }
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
        Assert.Equal(88, registered.Count);
    }

    [Fact]
    public void DatabasePoolingIsDisabled() => Assert.False(new NpgsqlConnectionStringBuilder(server.Settings.ConnectionString).Pooling);
}

public sealed class DbLease(NpgsqlConnection connection) : IAsyncDisposable
{
    public Db Value { get; } = new(connection);
    public static async Task<DbLease> Open(NpgsqlDataSource source) => new(await source.OpenConnectionAsync());
    public ValueTask DisposeAsync() => connection.DisposeAsync();
}
