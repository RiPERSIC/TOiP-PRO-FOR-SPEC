using System.Net.Mail;
using System.Security.Claims;
using System.Text.Json.Nodes;

namespace Toir.Api;

public static class People
{
    private const string UserFields = "email password fullName position phone role workshopId brigadeId isActive";
    public static void Map(Api api, RouteGroupBuilder g, Security security)
    {
        api.Map(g, "POST", "/auth/login", async c =>
        {
            c.Body.Allowed("email password");
            var email = c.Body.Text("email", true, 254)!.ToLowerInvariant();
            var password = c.Body.Text("password", true, 256)!;
            var user = await c.Db.One("SELECT * FROM users WHERE email=$1", email);
            // Same expensive hash verification path for an unknown account.
            var hash = user?.Str("password_hash") ?? DummyHash.Value;
            if (!await Security.VerifyPassword(password, hash) || user is null)
                throw new ApiError(401, "Неверный email или пароль");
            if (!user.Bool("active"))
                throw new ApiError(403, "Пользователь деактивирован");
            await c.Db.Insert("audit_log", new Row { ["actor_id"] = user["id"], ["entity"] = "users", ["entity_id"] = user["id"], ["action"] = "LOGIN", ["new_data"] = new JsonObject { ["event"] = "login" }, ["ip"] = c.Http.Connection.RemoteIpAddress?.ToString() });
            return await security.Tokens(c.Db, user);
        }, anonymous: true);
        api.Map(g, "POST", "/auth/refresh", async c =>
        {
            c.Body.Allowed("refreshToken");
            var token = c.Body.Text("refreshToken") ?? "";
            security.Decode(token, "refresh");
            var session = await c.Db.One("SELECT * FROM auth_sessions WHERE refresh_hash=$1 AND revoked_at IS NULL AND expires_at>now() FOR UPDATE", Json.Hash(token)) ?? throw new ApiError(401, "Refresh-токен отозван или истёк");
            var user = await c.Db.One("SELECT * FROM users WHERE id=$1 AND active", session["user_id"]) ?? throw new ApiError(401, "Пользователь недоступен");
            return await security.Tokens(c.Db, user, session.Str("id"));
        }, anonymous: true);
        api.Map(g, "POST", "/auth/logout", async c =>
        {
            var value = c.Http.Request.Headers.Authorization.ToString();
            if (value.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                try
                {
                    var claims = security.Decode(value[7..]);
                    await c.Db.Query("UPDATE auth_sessions SET revoked_at=now() WHERE id=$1 AND user_id=$2", claims.FindFirstValue("sid"), claims.FindFirstValue("sub"));
                }
                catch (ApiError) { }
            return null;
        }, anonymous: true);
        api.Map(g, "GET", "/auth/me", c => Task.FromResult<object?>(Wire.Of(c.User)));
        api.Map(g, "GET", "/users", async c =>
        {
            c.Require("admin");
            var f = new Filter();
            var q = Domain.Search(c);
            if (q != "")
                f.Add("full_name ILIKE ? OR email ILIKE ? OR position ILIKE ?", "%" + q + "%", "%" + q + "%", "%" + q + "%");
            if (c.Q("role") is string role)
                f.Add("role=?", role);
            return (await c.Db.Query("SELECT * FROM users WHERE " + f + " ORDER BY id", f.Args.ToArray())).Select(x => Wire.Of(x));
        });
        api.Map(g, "POST", "/users", async c => { c.Require("admin"); return Wire.Of(await c.Db.Insert("users", await UserData(c.Body, true))); }, status: 201);
        api.Map(g, "PUT", "/users/{item_id}", async c =>
        {
            c.Require("admin");
            c.Body.Allowed("password fullName position phone role workshopId brigadeId isActive");
            Domain.NonEmpty(c.Body);
            if (c.Id == c.User.Str("id") && ((c.Body.ContainsKey("isActive") && !c.Body.Flag("isActive")) || (c.Body.Text("role") is string r && r != "admin")))
                throw new ApiError(409, "Нельзя заблокировать или понизить себя");
            var data = await UserData(c.Body, false);
            var row = await c.Db.Update("users", c.Id, data) ?? throw new ApiError(404, "Пользователь не найден");
            if ((data.TryGetValue("active", out var a) && Equals(a, false)) || data.ContainsKey("password_hash"))
                await c.Db.Query("UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1", c.Id);
            return Wire.Of(row);
        });
        api.Map(g, "GET", "/workshops", async c =>
        {
            var f = new Filter();
            if (c.User.Str("role") == "master")
                f.Add("id=?", c.User["workshop_id"]);
            if (c.User.Str("role") == "brigade_member")
                f.Add("id=(SELECT workshop_id FROM brigades WHERE id=?)", c.User["brigade_id"]);
            return (await c.Db.Query("SELECT id,code short_name,name FROM workshops WHERE " + f + " ORDER BY id", f.Args.ToArray())).Select(x => Wire.Of(x));
        });
        api.Map(g, "POST", "/workshops", async c =>
        {
            c.Require("admin");
            c.Body.Allowed("code name");
            var row = await c.Db.Insert("workshops", new Row
            {
                ["code"] = c.Body.Text("code", true, 50),
                ["name"] = c.Body.Text("name", true, 200)
            });
            return new { id = row["id"], shortName = row.Str("code"), name = row.Str("name"), code = row.Str("code") };
        }, status: 201);
        api.Map(g, "GET", "/brigades", Brigades);
        api.Map(g, "POST", "/brigades", CreateBrigade, status: 201);
        api.Map(g, "PUT", "/brigades/{item_id}/leader", SetBrigadeLeader);
        api.Map(g, "GET", "/search", async c =>
        {
            var q = Domain.Search(c, "q");
            if (q.Length == 0)
                return new
                {
                    workOrders = Array.Empty<object>(),
                    equipment = Array.Empty<object>(),
                    users = Array.Empty<object>()
                };
            var value = "%" + q + "%";
            var ef = new Filter();
            Domain.EquipmentScope(c, ef);
            ef.Add("e.deleted_at IS NULL AND (e.name ILIKE ? OR e.model ILIKE ? OR e.inventory_number ILIKE ?)", value, value, value);
            var wf = new Filter();
            Domain.OrderScope(c, wf);
            wf.Add("w.number ILIKE ? OR w.description ILIKE ? OR e.name ILIKE ? OR e.model ILIKE ?", value, value, value, value);
            var equipment = await c.Db.Query("SELECT e.* FROM equipment e WHERE " + ef + " ORDER BY e.id LIMIT 5", ef.Args.ToArray());
            var orders = await c.Db.Query(Domain.OrderSelect + " " + Domain.OrderJoin + " WHERE " + wf + " ORDER BY w.created_at DESC,w.id LIMIT 5", wf.Args.ToArray());
            var users = c.User.Str("role") == "admin" ? await c.Db.Query("SELECT * FROM users WHERE full_name ILIKE $1 OR email ILIKE $1 OR position ILIKE $1 ORDER BY id LIMIT 5", value) : [];
            return new
            {
                workOrders = orders.Select(x => Wire.Of(x, "order")),
                equipment = equipment.Select(x => Wire.Of(x, "equipment")),
                users = users.Select(x => Wire.Of(x))
            };
        });
        api.Map(g, "GET", "/notifications", async c => (await c.Db.Query("SELECT * FROM notifications WHERE user_id=$1" + (Domain.Flag(c.Q("unread")) ? " AND read_at IS NULL" : "") + " ORDER BY created_at DESC,id LIMIT 1000", c.User["id"])).Select(Notification));
        api.Map(g, "POST", "/notifications/read-all", async c => { var rows = await c.Db.Query("UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL RETURNING id", c.User["id"]); foreach (var row in rows) c.Emit("notification", row.Str("id"), "read"); return new { updated = rows.Count }; });
        api.Map(g, "POST", "/notifications/{item_id}/read", async c => { var n = await c.Db.One("UPDATE notifications SET read_at=coalesce(read_at,now()) WHERE id=$1 AND user_id=$2 RETURNING *", c.Id, c.User["id"]) ?? throw new ApiError(404, "Уведомление не найдено"); c.Emit("notification", c.Id, "read"); return Notification(n); });
        api.Map(g, "GET", "/audit", async c => { c.Require("admin", "manager"); var f = new Filter(); if (c.Q("entity") is string entity) f.Add("t.entity=?", entity); if (c.Q("entityId") is string id) f.Add("t.entity_id=?", id); return await Domain.Page(c, "SELECT t.*", "FROM audit_log t", f, "t.id DESC"); });
        api.Map(g, "POST", "/integrations/1c/sync", async c =>
        {
            c.Require("admin", "engineer");
            var result = new
            {
                status = "stub",
                system = "1С:Управление производством",
                sent = 0,
                received = 0,
                message = "Учебная заглушка; внешнее соединение не выполняется"
            };
            await c.Db.Insert("integration_log", new Row { ["actor_id"] = c.User["id"], ["system"] = "1c", ["result"] = Json.Object(result) });
            return result;
        });
    }
    private static readonly Lazy<string> DummyHash = new(() => Security.HashPassword("unused-timing-placeholder").GetAwaiter().GetResult());
    public static string? PasswordProblem(string password)
    {
        var problems = new List<string>();
        if (password.Length < 8)
            problems.Add("минимум 8 символов");
        if (!password.Any(char.IsUpper))
            problems.Add("хотя бы одна заглавная буква");
        if (!password.Any(char.IsLower))
            problems.Add("хотя бы одна строчная буква");
        if (!password.Any(char.IsDigit))
            problems.Add("хотя бы одна цифра");
        if (!password.Any(x => !char.IsLetterOrDigit(x) && !char.IsWhiteSpace(x)))
            problems.Add("хотя бы один специальный символ");
        return problems.Count == 0 ? null : "Требуется " + string.Join(", ", problems);
    }
    private static async Task<Row> UserData(JsonObject b, bool create)
    {
        b.Allowed(UserFields);
        var d = new Row();
        if (create)
        {
            var email = b.Text("email", true, 254)!.ToLowerInvariant();
            if (!MailAddress.TryCreate(email, out var parsed) || parsed.Address != email)
                throw new ApiError(400, "Некорректный email");
            d["email"] = email;
        }
        foreach (var (wire, sql) in new[] { ("fullName", "full_name"), ("position", "position"), ("phone", "phone"), ("workshopId", "workshop_id"), ("brigadeId", "brigade_id") })
            if (create || b.ContainsKey(wire))
                d[sql] = b.Text(wire, create && wire == "fullName", wire is "workshopId" or "brigadeId" ? 80 : 200);
        if (d.GetValueOrDefault("phone") is string phone && !System.Text.RegularExpressions.Regex.IsMatch(phone, @"^\+?[0-9 ()-]{7,25}$"))
            throw new ApiError(400, "Некорректный номер телефона");
        if (create || b.ContainsKey("password"))
        {
            var p = b.Text("password", true, 256)!;
            if (PasswordProblem(p) is string problem)
                throw new ApiError(400, "Пароль не соответствует требованиям безопасности", new { password = problem });
            d["password_hash"] = await Security.HashPassword(p);
        }
        if (create || b.ContainsKey("role"))
            d["role"] = b.Enum("role", "admin manager engineer master brigade_member");
        if (create || b.ContainsKey("isActive"))
            d["active"] = b.Flag("isActive");
        return d;
    }
    private static async Task<object?> Brigades(Call c)
    {
        var f = new Filter();
        if (c.User.Str("role") == "master")
            f.Add("b.workshop_id=? OR b.workshop_id IS NULL", c.User["workshop_id"]);
        if (c.User.Str("role") == "brigade_member")
            f.Add("b.id=?", c.User["brigade_id"]);
        var rows = await c.Db.Query("SELECT b.*,ws.name workshop_name FROM brigades b LEFT JOIN workshops ws ON ws.id=b.workshop_id WHERE " + f + " ORDER BY b.id", f.Args.ToArray());
        var result = new List<object>();
        foreach (var b in rows)
            result.Add(await BrigadeWire(c, b));
        return result;
    }

    private static async Task<object?> CreateBrigade(Call c)
    {
        c.Require("admin", "master");
        c.Body.Allowed("code name specialization workshopId isActive");
        var workshopId = c.Body.Text("workshopId", true, 80)!;
        if (c.User.Str("role") == "master" && workshopId != c.User.Str("workshop_id"))
            throw new ApiError(403, "Можно создавать бригады только в своём цехе");
        var row = await c.Db.Insert("brigades", new Row
        {
            ["code"] = c.Body.Text("code", true, 100),
            ["name"] = c.Body.Text("name", true, 200),
            ["specialization"] = c.Body.Text("specialization", true, 200),
            ["workshop_id"] = workshopId,
            ["active"] = c.Body.Flag("isActive")
        });
        return await BrigadeWire(c, (await BrigadeRow(c, row.Str("id")))!);
    }

    private static async Task<object?> SetBrigadeLeader(Call c)
    {
        c.Require("admin", "master");
        c.Body.Allowed("leaderId");
        if (!c.Body.ContainsKey("leaderId"))
            throw new ApiError(400, "Обязательное поле: leaderId");
        var leaderId = c.Body.Text("leaderId", false, 80);
        if (leaderId is { Length: 0 })
            leaderId = null;
        var brigade = await c.Db.One("SELECT * FROM brigades WHERE id=$1 FOR UPDATE", c.Id) ?? throw new ApiError(404, "Бригада не найдена");
        if (c.User.Str("role") == "master" && brigade["workshop_id"] is not null && brigade.Str("workshop_id") != c.User.Str("workshop_id"))
            throw new ApiError(403, "Бригада другого цеха");
        if (leaderId is not null && await c.Db.One("SELECT id FROM users WHERE id=$1 AND brigade_id=$2 AND active", leaderId, c.Id) is null)
            throw new ApiError(400, "Бригадир должен состоять в активной бригаде");
        await c.Db.Update("brigades", c.Id, new Row { ["leader_id"] = leaderId });
        return await BrigadeWire(c, (await BrigadeRow(c, c.Id))!);
    }

    private static Task<Row?> BrigadeRow(Call c, string id) =>
        c.Db.One("SELECT b.*,ws.name workshop_name FROM brigades b LEFT JOIN workshops ws ON ws.id=b.workshop_id WHERE b.id=$1", id);

    private static async Task<object> BrigadeWire(Call c, Row b)
    {
        var members = await c.Db.Query("SELECT " + (c.User.Str("role") == "admin" ? "*" : "id,full_name,position,active,role,brigade_id") + " FROM users WHERE brigade_id=$1 ORDER BY id", b["id"]);
        var of = new Filter();
        Domain.OrderScope(c, of);
        of.Add("w.brigade_id=? AND w.status IN('created','assigned','in_progress','awaiting_parts')", b["id"]);
        var count = (await c.Db.One("SELECT count(*) n FROM work_orders w WHERE " + of, of.Args.ToArray()))!.Num("n");
        var wire = Wire.Of(b);
        wire["members"] = members.Select(x => Wire.Of(x));
        wire["memberIds"] = members.Select(x => x["id"]);
        wire["activeOrders"] = count;
        wire["loadPct"] = Math.Min(100, count * 20);
        return wire;
    }
    public static object Notification(Row r) => new { id = r["id"], type = r.Str("kind"), title = r.Str("title"), body = r.Str("message"), link = (r.Str("kind") switch { "work_order" => "/work-orders/", "equipment" => "/equipment/", "material" => "/materials/", "schedule" => "/maintenance-schedule/", _ => "/" }) + r.Str("entity_id"), isRead = r["read_at"] is not null, createdAt = r["created_at"], severity = r.Str("severity") };
}
