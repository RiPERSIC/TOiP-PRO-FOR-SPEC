using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text.Json.Nodes;

namespace Toir.Api;

public static class WorkOrders
{
    private const string Fields = "equipmentId maintenanceTypeId type priority description reason brigadeId plannedStart plannedEnd";
    public static async Task<Row> Data(Call c, JsonObject b, Row? old = null)
    {
        b.Allowed(Fields);
        var start = b.Instant("plannedStart") ?? Json.Now.AddMinutes(1);
        var end = b.Instant("plannedEnd") ?? start.AddHours(8);
        if (end <= start)
            throw new ApiError(400, "Конец должен быть позже начала");
        var type = b.Enum("type", "planned emergency current");
        var reason = b.Text("reason", false, 1000);
        if (type == "emergency" && string.IsNullOrEmpty(reason))
            throw new ApiError(400, "Причина обязательна для аварийной заявки");
        return new()
        {
            ["equipment_id"] = b.Text("equipmentId", true, 80),
            ["maintenance_type_id"] = b.Text("maintenanceTypeId", false, 80),
            ["type"] = type,
            ["priority"] = b.Enum("priority", "low medium high critical"),
            ["description"] = b.Text("description", true, 500),
            ["cause"] = reason,
            ["planned_start"] = start,
            ["planned_end"] = end
        };
    }
    public static void Map(Api api, RouteGroupBuilder g)
    {
        api.Map(g, "GET", "/work-orders", List);
        api.Map(g, "POST", "/work-orders", async c =>
        {
            c.Require("admin", "engineer", "master");
            var d = await Data(c, c.Body);
            var e = await Domain.Equipment(c, (string)d["equipment_id"]!, true);
            if (e.Str("status") != "active")
                throw new ApiError(409, "Создавать заявку можно только для активного оборудования");
            if (d["maintenance_type_id"] is string mt && await c.Db.One("SELECT id FROM maintenance_types WHERE id=$1 AND active", mt) is null)
                throw new ApiError(400, "Вид ТО недоступен");
            var brigade = c.Body.Text("brigadeId", false, 80);
            await Domain.Brigade(c, e, brigade);
            d["created_by"] = c.User["id"];
            d["brigade_id"] = brigade;
            var w = await c.Db.Insert("work_orders", d);
            if (w.Str("priority") == "critical")
                await Domain.Notify(c, w, "Критическая заявка " + w.Str("number"));
            c.Emit("work_order", w.Str("id"), w.Str("status"));
            return await Domain.OrderWire(c, w.Str("id"));
        }, status: 201, idempotent: true);
        api.Map(g, "GET", "/work-orders/{item_id}", Detail);
        api.Map(g, "POST", "/work-orders/{item_id}/description", async c =>
        {
            c.Require("admin", "engineer", "master", "brigade_member");
            c.Body.Allowed("description expectedDescription");
            var description = c.Body.Text("description", true, 500)!;
            var expected = c.Body.Text("expectedDescription", true, 500)!;
            var order = await Domain.Order(c, c.Id, true);
            if (order.Str("status") is "completed" or "closed" or "cancelled")
                throw new ApiError(409, "Завершённую заявку нельзя изменить");
            if (order.Str("description") != expected)
                throw new ApiError(409, "Описание заявки уже изменилось. Откройте её заново");
            await c.Db.Update("work_orders", c.Id, new Row { ["description"] = description });
            c.Emit("work_order", c.Id, "updated");
            return await Domain.OrderWire(c, c.Id);
        });
        api.Map(g, "PUT", "/work-orders/{item_id}", async c =>
        {
            c.Require("admin", "engineer", "master");
            c.Body.Allowed("description reason type priority brigadeId plannedStart plannedEnd");
            Domain.NonEmpty(c.Body);
            var old = await Domain.Order(c, c.Id, true);
            OwnEngineer(c, old);
            if (new[] { "completed", "closed", "cancelled" }.Contains(old.Str("status")))
                throw new ApiError(409, "Заявка завершена");
            var merged = Domain.Merge(c.Body, old, "order", Fields.Split(' '));
            var d = await Data(c, merged, old);
            d.Remove("equipment_id");
            d.Remove("maintenance_type_id");
            var brigade = merged.Text("brigadeId");
            if (brigade != old.Str("brigade_id") && brigade is not null && !new[] { "created", "assigned" }.Contains(old.Str("status")))
                throw new ApiError(409, "Нельзя сменить бригаду после начала");
            await Domain.Brigade(c, await Domain.Equipment(c, old.Str("equipment_id")), brigade);
            d["brigade_id"] = brigade;
            await c.Db.Update("work_orders", c.Id, d);
            c.Emit("work_order", c.Id, "updated");
            return await Domain.OrderWire(c, c.Id);
        });
        api.Map(g, "DELETE", "/work-orders/{item_id}", async c =>
        {
            c.Require("admin", "engineer", "master");
            var w = await Domain.Order(c, c.Id, true);
            OwnEngineer(c, w);
            if (w.Str("status") != "created")
                throw new ApiError(409, "Удаляется только созданная заявка");
            await c.Db.Query("DELETE FROM work_orders WHERE id=$1", c.Id);
            c.Emit("work_order", c.Id, "deleted");
            return new
            {
                id = c.Id
            };
        });
        api.Map(g, "POST", "/work-orders/{item_id}/assign", Assign);
        api.Map(g, "POST", "/work-orders/{item_id}/start", Start);
        api.Map(g, "POST", "/work-orders/{item_id}/await-parts", async c =>
        {
            c.Require("admin", "master", "brigade_member");
            c.Body.Allowed("reason");
            var reason = c.Body.Text("reason", true, 1000);
            var w = await Domain.Order(c, c.Id, true);
            if (w.Str("status") != "in_progress")
                throw new ApiError(409, "Заявка должна быть в работе");
            await c.Db.Update("work_orders", c.Id, new Row { ["status"] = "awaiting_parts" });
            await Domain.Notify(c, w, "Ожидание материалов: " + reason);
            c.Emit("work_order", c.Id, "awaiting_parts");
            return await Domain.OrderWire(c, c.Id);
        });
        api.Map(g, "POST", "/work-orders/{item_id}/resume", Resume);
        api.Map(g, "POST", "/work-orders/{item_id}/complete", Complete, idempotent: true);
        api.Map(g, "POST", "/work-orders/{item_id}/close", Close);
        api.Map(g, "POST", "/work-orders/{item_id}/cancel", Cancel);
        api.Map(g, "POST", "/work-orders/{item_id}/materials", async c => { c.Require("admin", "master", "brigade_member"); var w = await Domain.Order(c, c.Id, true); if (w.Str("status") != "in_progress") throw new ApiError(409, "Списание доступно только во время работ"); var usage = await Usage(c, w, c.Body); c.Emit("work_order", c.Id, "in_progress"); return Wire.Of(usage, "usage"); }, status: 201);
        api.Map(g, "GET", "/work-orders/{item_id}/photos", async c =>
        {
            await Domain.Order(c, c.Id);
            var rows = await c.Db.Query("SELECT id,order_id,kind,file_name,mime_type,created_at FROM work_order_photos WHERE order_id=$1 ORDER BY created_at,id", c.Id);
            return rows.Select(x =>
            {
                var id = x.Str("id");
                return new
                {
                    id,
                    orderId = c.Id,
                    kind = x.Str("kind"),
                    fileName = x.Str("file_name"),
                    mimeType = x.Str("mime_type"),
                    createdAt = x["created_at"],
                    url = $"/api/v1/work-orders/{c.Id}/photos/{id}/file"
                };
            });
        });
        api.Map(g, "POST", "/work-orders/{item_id}/photos", async c =>
        {
            c.Require("admin", "master", "brigade_member");
            await Domain.Order(c, c.Id, true);
            if (!c.Http.Request.HasFormContentType)
                throw new ApiError(400, "Ожидается multipart/form-data");
            var form = await c.Http.Request.ReadFormAsync();
            var file = form.Files.GetFile("file") ?? throw new ApiError(400, "Необходимо поле file");
            var kind = (form["kind"].FirstOrDefault() ?? "").Trim();
            if (kind is not ("before" or "after"))
                throw new ApiError(400, "Поле kind: before или after");
            var operation = (form["operationId"].FirstOrDefault() ?? "").Trim();
            if (operation.Length > 128)
                throw new ApiError(400, "operationId: максимум 128 символов");
            if (file.Length is 0 or > 5 * 1024 * 1024)
                throw new ApiError(400, "Фото: допустимый размер до 5 МБ");

            using var stream = new MemoryStream();
            await file.CopyToAsync(stream);
            var content = stream.ToArray();
            var (mime, suffix) = PhotoFormat(content);
            var checksum = Convert.ToHexStringLower(SHA256.HashData(content));
            if (operation.Length == 0)
                operation = Guid.NewGuid().ToString();

            var previous = await c.Db.One("SELECT * FROM work_order_photos WHERE actor_id=$1 AND operation_id=$2", c.User["id"], operation);
            if (previous is not null)
            {
                if (previous.Str("order_id") != c.Id || previous.Str("kind") != kind || previous.Str("content_hash") != checksum)
                    throw new ApiError(409, "Идентификатор операции уже использован для другого снимка");
                return PhotoWire(previous);
            }

            var name = Path.GetFileName((file.FileName ?? "photo").Replace('\\', '/'));
            if (name.Length == 0)
                name = "photo" + suffix;
            name = name[..Math.Min(name.Length, 180)];
            if (!name.EndsWith(".jpg", StringComparison.OrdinalIgnoreCase) && !name.EndsWith(".jpeg", StringComparison.OrdinalIgnoreCase)
                && !name.EndsWith(".png", StringComparison.OrdinalIgnoreCase)
                && !name.EndsWith(".webp", StringComparison.OrdinalIgnoreCase))
                name = "photo" + suffix;

            var row = await c.Db.Insert("work_order_photos", new Row
            {
                ["order_id"] = c.Id,
                ["actor_id"] = c.User["id"],
                ["operation_id"] = operation,
                ["kind"] = kind,
                ["file_name"] = name,
                ["mime_type"] = mime,
                ["content"] = content,
                ["content_hash"] = checksum
            });
            return PhotoWire(row);
        }, status: 201);
        api.Map(g, "GET", "/work-orders/{item_id}/photos/{photo_id}/file", async c =>
        {
            await Domain.Order(c, c.Id);
            var photoId = c.Http.Request.RouteValues["photo_id"]?.ToString() ?? "";
            var photo = await c.Db.One("SELECT file_name,mime_type,content FROM work_order_photos WHERE id=$1 AND order_id=$2", photoId, c.Id)
                ?? throw new ApiError(404, "Фото не найдено");
            return Results.File((byte[])photo["content"]!, photo.Str("mime_type"), photo.Str("file_name"));
        });
    }
    private static object PhotoWire(Row x) => new
    {
        id = x.Str("id"),
        orderId = x.Str("order_id"),
        kind = x.Str("kind"),
        fileName = x.Str("file_name"),
        mimeType = x.Str("mime_type"),
        createdAt = x["created_at"],
        url = $"/api/v1/work-orders/{x.Str("order_id")}/photos/{x.Str("id")}/file"
    };
    private static (string Mime, string Suffix) PhotoFormat(byte[] content)
    {
        if (IsWebp(content))
        {
            ValidateWebp(content);
            return ("image/webp", ".webp");
        }
        if (IsPng(content))
        {
            ValidatePng(content);
            return ("image/png", ".png");
        }
        if (IsJpeg(content))
        {
            ValidateJpeg(content);
            return ("image/jpeg", ".jpg");
        }
        throw new ApiError(400, "Поддерживаются фотографии WebP, JPEG и PNG");
    }
    private static bool IsWebp(byte[] data) => data.Length >= 30 && data.AsSpan(0, 4).SequenceEqual("RIFF"u8)
        && data.AsSpan(8, 4).SequenceEqual("WEBP"u8);
    private static void ValidateWebp(byte[] data)
    {
        if (BinaryPrimitives.ReadUInt32LittleEndian(data.AsSpan(4, 4)) != data.Length - 8)
            throw new ApiError(400, "Фото WebP повреждено");
        var chunk = data.AsSpan(12, 4);
        var length = BinaryPrimitives.ReadUInt32LittleEndian(data.AsSpan(16, 4));
        if (length > data.Length - 20 || 20L + length + (length & 1) > data.Length)
            throw new ApiError(400, "Фото WebP повреждено");
        int width, height;
        if (chunk.SequenceEqual("VP8 "u8) && length >= 10 && data[23] == 0x9D && data[24] == 0x01 && data[25] == 0x2A)
        {
            width = BinaryPrimitives.ReadUInt16LittleEndian(data.AsSpan(26, 2)) & 0x3FFF;
            height = BinaryPrimitives.ReadUInt16LittleEndian(data.AsSpan(28, 2)) & 0x3FFF;
        }
        else if (chunk.SequenceEqual("VP8L"u8) && length >= 5 && data[20] == 0x2F)
        {
            var bits = BinaryPrimitives.ReadUInt32LittleEndian(data.AsSpan(21, 4));
            width = (int)(bits & 0x3FFF) + 1;
            height = (int)((bits >> 14) & 0x3FFF) + 1;
        }
        else if (chunk.SequenceEqual("VP8X"u8) && length >= 10)
        {
            width = 1 + data[24] + (data[25] << 8) + (data[26] << 16);
            height = 1 + data[27] + (data[28] << 8) + (data[29] << 16);
        }
        else throw new ApiError(400, "Фото WebP повреждено");
        CheckDimensions(width, height);
    }
    private static bool IsPng(byte[] data) =>
        data.Length > 8 && data[0] == 0x89 && data[1] == 0x50 && data[2] == 0x4E && data[3] == 0x47
        && data[4] == 0x0D && data[5] == 0x0A && data[6] == 0x1A && data[7] == 0x0A;
    private static bool IsJpeg(byte[] data) =>
        data.Length > 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF;
    private static void ValidatePng(byte[] data)
    {
        var pos = 8;
        var first = true;
        var done = false;
        while (pos + 12 <= data.Length)
        {
            var length = BinaryPrimitives.ReadInt32BigEndian(data.AsSpan(pos, 4));
            if (length < 0 || pos + 12 + length > data.Length)
                throw new ApiError(400, "Фото повреждено или имеет недопустимый формат");
            var type = data.AsSpan(pos + 4, 4);
            if (first && (length != 13 || !type.SequenceEqual("IHDR"u8)))
                throw new ApiError(400, "Фото повреждено или имеет недопустимый формат");
            first = false;
            if (type.SequenceEqual("IHDR"u8))
                CheckDimensions(BinaryPrimitives.ReadInt32BigEndian(data.AsSpan(pos + 8, 4)),
                    BinaryPrimitives.ReadInt32BigEndian(data.AsSpan(pos + 12, 4)));
            var crc = Crc32(data.AsSpan(pos + 4, 4 + length));
            if (BinaryPrimitives.ReadUInt32BigEndian(data.AsSpan(pos + 8 + length, 4)) != crc)
                throw new ApiError(400, "Фото повреждено или имеет недопустимый формат");
            pos += 12 + length;
            if (type.SequenceEqual("IEND"u8))
            {
                done = true;
                break;
            }
        }
        if (!done || first || pos != data.Length)
            throw new ApiError(400, "Фото повреждено или имеет недопустимый формат");
    }
    private static void ValidateJpeg(byte[] data)
    {
        if (data[^2] != 0xFF || data[^1] != 0xD9)
            throw new ApiError(400, "Фото повреждено или имеет недопустимый формат");
        var pos = 2;
        var hasFrame = false;
        while (pos + 4 <= data.Length)
        {
            if (data[pos] != 0xFF)
                throw new ApiError(400, "Фото повреждено или имеет недопустимый формат");
            var marker = data[pos + 1];
            if (marker is 0xD9 or 0xDA)
                break;
            if (marker is 0x01 or >= 0xD0 and <= 0xD7)
            {
                pos += 2;
                continue;
            }
            var length = BinaryPrimitives.ReadUInt16BigEndian(data.AsSpan(pos + 2, 2));
            if (length < 2 || pos + 2 + length > data.Length)
                throw new ApiError(400, "Фото повреждено или имеет недопустимый формат");
            if (marker is 0xC0 or 0xC1 or 0xC2 or 0xC3 or 0xC5 or 0xC6 or 0xC7 or 0xC9 or 0xCA or 0xCB or 0xCD or 0xCE or 0xCF)
            {
                if (length < 7)
                    throw new ApiError(400, "Фото повреждено или имеет недопустимый формат");
                var height = BinaryPrimitives.ReadUInt16BigEndian(data.AsSpan(pos + 5, 2));
                var width = BinaryPrimitives.ReadUInt16BigEndian(data.AsSpan(pos + 7, 2));
                CheckDimensions(width, height);
                hasFrame = true;
            }
            pos += 2 + length;
        }
        if (!hasFrame)
            throw new ApiError(400, "Фото повреждено или имеет недопустимый формат");
    }
    private static void CheckDimensions(int width, int height)
    {
        if (width <= 0 || height <= 0)
            throw new ApiError(400, "Фото повреждено или имеет недопустимый формат");
        if ((long)width * height > 25_000_000)
            throw new ApiError(400, "Разрешение фото: не более 25 мегапикселей");
    }
    private static uint Crc32(ReadOnlySpan<byte> data)
    {
        var crc = 0xFFFFFFFFu;
        foreach (var b in data)
        {
            crc ^= b;
            for (var i = 0; i < 8; i++)
                crc = (crc & 1) != 0 ? (crc >> 1) ^ 0xEDB88320u : crc >> 1;
        }
        return ~crc;
    }
    private static void OwnEngineer(Call c, Row w)
    {
        if (c.User.Str("role") == "engineer" && w.Str("created_by") != c.User.Str("id"))
            throw new ApiError(403, "Изменять можно только свои заявки");
    }
    private static async Task<object?> List(Call c)
    {
        var f = new Filter();
        Domain.OrderScope(c, f);
        Domain.WorkshopFilter(c, f);
        var states = c.Csv("status");
        if (states.Any(s => !new[] { "created", "assigned", "in_progress", "awaiting_parts", "completed", "closed", "canceled" }.Contains(s)))
            throw new ApiError(400, "Некорректный статус заявки");
        f.In("w.status", states.Select(x => x == "canceled" ? "cancelled" : x));
        f.In("w.priority", c.Csv("priority"), ["low", "medium", "high", "critical"]);
        f.In("w.type", c.Csv("type"), ["planned", "emergency", "current"]);
        foreach (var (param, col) in new[] { ("equipmentId", "w.equipment_id"), ("brigadeId", "w.brigade_id"), ("createdById", "w.created_by") })
            f.In(col, c.Csv(param));
        if (Domain.Flag(c.Q("overdue")))
            f.Add("w.planned_end<now() AND w.status NOT IN('completed','closed','cancelled')");
        foreach (var key in new[] { "from", "to" })
        if (c.Q(key) is string date)
            f.Add("w.created_at" + (key == "from" ? ">=" : "<") + "?", Analytics.Boundary(date, key == "to"));
        var q = Domain.Search(c);
        if (q != "")
            f.Add("w.number ILIKE ? OR w.description ILIKE ? OR w.cause ILIKE ? OR e.name ILIKE ? OR e.model ILIKE ?", Enumerable.Repeat<object?>("%" + q + "%", 5).ToArray());
        var sorts = new Dictionary<string, string> { { "number", "w.number" }, { "status", "w.status" }, { "priority", "CASE w.priority WHEN 'low' THEN 1 WHEN 'medium' THEN 2 WHEN 'high' THEN 3 ELSE 4 END" }, { "type", "w.type" }, { "createdAt", "w.created_at" }, { "updatedAt", "w.updated_at" }, { "plannedStart", "w.planned_start" }, { "plannedEnd", "w.planned_end" }, { "equipmentName", "e.name" }, { "brigadeCode", "b.code" }, { "createdByName", "u.full_name" }, { "actualEnd", "w.actual_end" } };
        var raw = c.Q("sort") ?? "createdAt_desc";
        var sort = raw.EndsWith("_asc") ? raw[..^4] : raw.EndsWith("_desc") ? raw[..^5] : raw;
        var order = c.Q("order") ?? "desc";
        if (order is not ("asc" or "desc"))
            throw new ApiError(400, "Некорректная сортировка");
        order = order == "asc" || raw.EndsWith("_asc") ? "asc" : "desc";
        return await Domain.Page(c, Domain.OrderSelect, Domain.OrderJoin, f, sorts.GetValueOrDefault(sort, "w.created_at") + " " + order + ",w.number,w.id", "order");
    }
    private static async Task<object?> Detail(Call c)
    {
        var w = await Domain.Order(c, c.Id);
        var e = await Domain.Equipment(c, w.Str("equipment_id"));
        var timeline = await c.Db.Query("SELECT a.id,a.new_data->>'status' status,a.actor_id,u.full_name actor_name,a.created_at FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id WHERE a.entity='work_orders' AND a.entity_id=$1 AND a.new_data->>'status' IS DISTINCT FROM a.old_data->>'status' ORDER BY a.id", c.Id);
        var materials = await c.Db.Query("SELECT u.*,m.name material_name,m.unit FROM material_usages u JOIN materials m ON m.id=u.material_id WHERE u.work_order_id=$1 ORDER BY u.created_at", c.Id);
        var brigade = await c.Db.One("SELECT * FROM brigades WHERE id=$1", w["brigade_id"]);
        var creator = await c.Db.One("SELECT id,full_name,position FROM users WHERE id=$1", w["created_by"]);
        return new
        {
            workOrder = await Domain.OrderWire(c, c.Id),
            timeline = timeline.Select(x => new { id = x["id"]!.ToString(), workOrderId = c.Id, status = Wire.State(x.Str("status")), changedById = x["actor_id"], changedByName = x["actor_name"], changedAt = x["created_at"] }),
            materials = materials.Select(x => Wire.Of(x, "usage")),
            equipment = Wire.Of(e, "equipment"),
            brigade = brigade is null ? null : Wire.Of(brigade),
            createdBy = creator is null ? null : Wire.Of(creator)
        };
    }
    private static async Task<object?> Assign(Call c)
    {
        c.Require("admin", "engineer", "master");
        c.Body.Allowed("brigadeId");
        var id = c.Body.Text("brigadeId", true, 80)!;
        var w = await Domain.Order(c, c.Id, true);
        if (w.Str("status") is not ("created" or "assigned"))
            throw new ApiError(409, "Назначение недоступно в текущем статусе");
        await Domain.Brigade(c, await Domain.Equipment(c, w.Str("equipment_id")), id);
        w = (await c.Db.Update("work_orders", c.Id, new Row { ["brigade_id"] = id, ["status"] = "assigned" }))!;
        if (w["schedule_id"] is string sc)
            await c.Db.Update("schedules", sc, new Row { ["brigade_id"] = id, ["status"] = "assigned" });
        await Domain.Notify(c, w, "Назначена заявка " + w.Str("number"));
        c.Emit("work_order", c.Id, "assigned");
        return await Domain.OrderWire(c, c.Id);
    }
    private static async Task<object?> Start(Call c)
    {
        c.Require("admin", "master", "brigade_member");
        var w = await Domain.Order(c, c.Id, true);
        if (w.Str("status") == "awaiting_parts")
            return await Resume(c);
        if (w.Str("status") != "assigned")
            throw new ApiError(409, "Сначала назначьте бригаду");
        var e = await Domain.Equipment(c, w.Str("equipment_id"), true);
        if (e.Str("status") == "decommissioned")
            throw new ApiError(409, "Оборудование списано");
        if (await c.Db.One("SELECT id FROM work_orders WHERE equipment_id=$1 AND status IN('in_progress','awaiting_parts')", e["id"]) is not null)
            throw new ApiError(409, "На оборудовании уже выполняются работы");
        w = (await c.Db.Update("work_orders", c.Id, new Row { ["status"] = "in_progress", ["actual_start"] = Json.Now }))!;
        await c.Db.Update("equipment", e.Str("id"), new Row { ["status"] = "in_repair", ["updated_by"] = c.User["id"] });
        if (w["schedule_id"] is string sc)
            await c.Db.Update("schedules", sc, new Row { ["status"] = "in_progress" });
        await Domain.Notify(c, w, "Начаты работы по заявке " + w.Str("number"));
        c.Emit("work_order", c.Id, "in_progress");
        c.Emit("equipment", e.Str("id"), "in_repair");
        return await Domain.OrderWire(c, c.Id);
    }
    private static async Task<object?> Resume(Call c)
    {
        c.Require("admin", "master", "brigade_member");
        var w = await Domain.Order(c, c.Id, true);
        if (w.Str("status") != "awaiting_parts")
            throw new ApiError(409, "Заявка не ожидает материалы");
        await c.Db.Update("work_orders", c.Id, new Row { ["status"] = "in_progress" });
        c.Emit("work_order", c.Id, "in_progress");
        return await Domain.OrderWire(c, c.Id);
    }
    private static async Task<Row> Usage(Call c, Row w, JsonObject b)
    {
        b.Allowed("materialId quantity comment");
        var id = b.Text("materialId", true, 80)!;
        var qty = b.Number("quantity", 0.001m);
        if (await c.Db.One("SELECT id FROM materials WHERE id=$1", id) is null)
            throw new ApiError(400, "Неизвестный материал");
        return await c.Db.Insert("material_usages", new Row { ["work_order_id"] = w["id"], ["material_id"] = id, ["quantity"] = qty, ["unit_price"] = 0m, ["comment"] = b.Text("comment", false, 500) ?? "Списание по заявке " + w.Str("number"), ["created_by"] = c.User["id"] });
    }
    private static async Task<object?> Complete(Call c)
    {
        c.Require("admin", "master", "brigade_member");
        c.Body.Allowed("report materials actualEnd");
        var report = c.Body.Text("report", true, 5000)!;
        var w = await Domain.Order(c, c.Id, true);
        if (w.Str("status") != "in_progress")
            throw new ApiError(409, "Заявка должна быть в работе");
        var end = c.Body.Instant("actualEnd") ?? Json.Now;
        if (end > Json.Now || end <= w.Time("actual_start"))
            throw new ApiError(400, "Некорректное время завершения");
        var rows = c.Body["materials"] as JsonArray ?? (c.Body["materials"] is null ? new JsonArray() : throw new ApiError(400, "materials должен быть массивом"));
        if (rows.Count > 100)
            throw new ApiError(400, "Не более 100 материалов");
        var totals = new SortedDictionary<string, decimal>(StringComparer.Ordinal);
        foreach (var node in rows)
        {
            if (node is not JsonObject b)
                throw new ApiError(400, "Некорректная строка материала");
            b.Allowed("materialId quantity comment");
            var id = b.Text("materialId", true, 80)!;
            totals[id] = totals.GetValueOrDefault(id) + b.Number("quantity", 0.001m);
        }
        foreach (var (id, qty) in totals)
            await Usage(c, w, new JsonObject { ["materialId"] = id, ["quantity"] = qty });
        w = (await c.Db.Update("work_orders", c.Id, new Row { ["status"] = "completed", ["actual_end"] = end, ["report"] = report }))!;
        await Domain.Notify(c, w, "Заявка " + w.Str("number") + " выполнена. Требуется приёмка");
        c.Emit("work_order", c.Id, "completed");
        return await Domain.OrderWire(c, c.Id);
    }
    private static async Task<object?> Close(Call c)
    {
        c.Require("admin", "master", "engineer");
        var w = await Domain.Order(c, c.Id, true);
        if (w.Str("status") != "completed")
            throw new ApiError(409, "Сначала завершите работы");
        await c.Db.Update("work_orders", c.Id, new Row { ["status"] = "closed" });
        await c.Db.Update("equipment", w.Str("equipment_id"), new Row { ["status"] = "active", ["updated_by"] = c.User["id"] });
        if (w["schedule_id"] is string sc)
            await c.Db.Update("schedules", sc, new Row { ["status"] = "completed" });
        if (w["maintenance_type_id"] is string mt)
        {
            var next = await c.Db.One("SELECT next_maintenance_date($1,$2) d", w["equipment_id"], mt);
            if (next?["d"] is not null)
                await c.Db.Query("INSERT INTO schedules(equipment_id,maintenance_type_id,planned_date,brigade_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING", w["equipment_id"], mt, next["d"], w["brigade_id"]);
        }
        c.Emit("work_order", c.Id, "closed");
        c.Emit("equipment", w.Str("equipment_id"), "active");
        return await Domain.OrderWire(c, c.Id);
    }
    private static async Task<object?> Cancel(Call c)
    {
        c.Require("admin", "engineer", "master");
        c.Body.Allowed("reason");
        var w = await Domain.Order(c, c.Id, true);
        OwnEngineer(c, w);
        if (w.Str("status") is not ("created" or "assigned") || w.Time("actual_start") is not null)
            throw new ApiError(409, "Начатую заявку отменить нельзя");
        var reason = c.Body.Text("reason", false, 1000) ?? "Отмена пользователем";
        w = (await c.Db.Update("work_orders", c.Id, new Row { ["status"] = "cancelled", ["cancel_reason"] = reason }))!;
        if (w["schedule_id"] is string sc)
            await c.Db.Update("schedules", sc, new Row { ["status"] = "cancelled", ["cancel_reason"] = reason });
        await Domain.Notify(c, w, "Заявка отменена: " + w.Str("number"));
        c.Emit("work_order", c.Id, "cancelled");
        return await Domain.OrderWire(c, c.Id);
    }
}
