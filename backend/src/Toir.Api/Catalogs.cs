using System.Globalization;
using System.Text.Json.Nodes;

namespace Toir.Api;

public static class Catalogs
{
    public const string EquipmentFields = "name model workshopId commissioningDate inventoryNumber factoryNumber startDate location status manufacturer warrantyUntil passportUrl comment runningHours";
    public const string TypeFields = "name periodicityDays periodHours durationHours description requiresStop isActive code";
    public const string MaterialFields = "name unit quantity minQuantity price storagePlace supplier code";
    public static Row EquipmentData(JsonObject b)
    {
        b.Allowed(EquipmentFields);
        var date = b.Date("commissioningDate", true)!.Value;
        return new()
        {
            ["name"] = b.Text("name", true, 200),
            ["model"] = b.Text("model", true, 200),
            ["workshop_id"] = b.Text("workshopId", true, 80),
            ["commissioned_on"] = date,
            ["started_on"] = b.Date("startDate") ?? date,
            ["inventory_number"] = b.Text("inventoryNumber", false, 80) ?? Json.Id(),
            ["serial_number"] = b.Text("factoryNumber", false, 200),
            ["location"] = b.Text("location", false, 200),
            ["status"] = b.Enum("status", "active repair idle decommissioned", "active") is "repair" ? "in_repair" : b.Text("status") ?? "active",
            ["manufacturer"] = b.Text("manufacturer", false, 200),
            ["warranty_until"] = b.Date("warrantyUntil"),
            ["passport_url"] = b.Text("passportUrl", false, 1000),
            ["running_hours"] = b.Number("runningHours", required: false, scale: 2)
        };
    }
    public static Row TypeData(JsonObject b)
    {
        b.Allowed(TypeFields);
        var days = b.Number("periodicityDays", scale: 0);
        var hours = b.Number("periodHours", required: false, scale: 2);
        if (days > 36500)
            throw new ApiError(400, "Слишком большая периодичность");
        if (hours >= 100000000m)
            throw new ApiError(400, "Слишком большая периодичность в моточасах");
        return new()
        {
            ["code"] = b.Text("code", false, 30) ?? "TO-" + Json.Id()[..8],
            ["name"] = b.Text("name", true, 200),
            ["description"] = b.Text("description", false, 3000) ?? "",
            ["period_days"] = days == 0 ? null : (int)days,
            ["period_hours"] = hours == 0 ? null : hours,
            ["duration_hours"] = b.Number("durationHours", 0.01m, scale: 2),
            ["requires_stop"] = b.Flag("requiresStop"),
            ["active"] = b.Flag("isActive")
        };
    }
    public static Row MaterialData(JsonObject b)
    {
        b.Allowed(MaterialFields);
        var name = b.Text("name", true, 200)!;
        if (name.Length < 2)
            throw new ApiError(400, "Название материала: минимум 2 символа");
        return new()
        {
            ["code"] = b.Text("code", false, 50) ?? "M-" + Json.Id()[..8],
            ["name"] = name,
            ["unit"] = b.Text("unit", true, 30),
            ["quantity"] = b.Number("quantity"),
            ["min_quantity"] = b.Number("minQuantity"),
            ["price"] = b.Number("price", scale: 2),
            ["location"] = b.Text("storagePlace", false, 200) ?? "Склад №1",
            ["supplier"] = b.Text("supplier", false, 200)
        };
    }
    public static void Map(Api api, RouteGroupBuilder g)
    {
        api.Map(g, "GET", "/equipment", async c =>
        {
            var f = new Filter();
            Domain.EquipmentScope(c, f);
            f.Add("e.deleted_at IS NULL");
            Domain.WorkshopFilter(c, f);
            var states = c.Csv("status");
            if (states.Any(s => !new[] { "active", "repair", "idle", "decommissioned" }.Contains(s)))
                throw new ApiError(400, "Некорректный статус");
            f.In("e.status", states.Select(s => s == "repair" ? "in_repair" : s));
            var q = Domain.Search(c);
            if (q != "")
                f.Add("e.name ILIKE ? OR e.model ILIKE ? OR e.inventory_number ILIKE ?", "%" + q + "%", "%" + q + "%", "%" + q + "%");
            if (c.Q("model") is { Length: > 0 } model)
                f.Add("e.model ILIKE ?", "%" + model + "%");
            var sorts = new Dictionary<string, string>
            {
                ["inventoryNumber"] = "e.inventory_number",
                ["name"] = "e.name",
                ["model"] = "e.model",
                ["status"] = "e.status",
                ["commissionedOn"] = "e.commissioned_on",
                ["location"] = "e.location"
            };
            var sortBy = c.Q("sortBy");
            var sortDir = c.Q("sortDir");
            if (sortDir is not null && sortDir is not ("asc" or "desc"))
                throw new ApiError(400, "sortDir: asc или desc");
            if (sortBy is not null && !sorts.ContainsKey(sortBy))
                throw new ApiError(400, "Некорректное поле сортировки: sortBy");
            var order = sortBy is null && sortDir is null ? "e.id" : sorts.GetValueOrDefault(sortBy ?? "inventoryNumber", "e.id") + " " + (sortDir ?? "asc");
            return await Domain.Page(c, "SELECT e.*", "FROM equipment e", f, order + ",e.id", "equipment");
        });
        api.Map(g, "GET", "/equipment/status-summary", async c =>
        {
            var f = new Filter();
            Domain.EquipmentScope(c, f);
            f.Add("e.deleted_at IS NULL");
            var rows = await c.Db.Query("SELECT e.status,count(*) n FROM equipment e WHERE " + f + " GROUP BY e.status", f.Args.ToArray());
            return new[] { "active", "repair", "idle", "decommissioned" }.Select(s => new { status = s, count = rows.FirstOrDefault(x => Wire.State(x.Str("status")) == s)?.Num("n") ?? 0 });
        });
        api.Map(g, "GET", "/equipment/{item_id}", EquipmentDetail);
        api.Map(g, "GET", "/equipment/{item_id}/documents", async c =>
        {
            var equipment = await Domain.Equipment(c, c.Id);
            // Python-версия отдаёт первым сформированный паспорт оборудования.
            static string Field(Row row, string column, string title)
            {
                if (!row.TryGetValue(column, out var value) || value is null)
                    return "";
                var text = value switch
                {
                    DateOnly day => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                    DateTime time => time.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                    _ => Convert.ToString(value, CultureInfo.InvariantCulture) ?? ""
                };
                return string.IsNullOrWhiteSpace(text) ? "" : $"{title}: {text}";
            }
            var passport = new
            {
                id = "passport-" + c.Id,
                title = "Паспорт оборудования",
                body = string.Join("\n", new[]
                {
                    Field(equipment, "name", "Оборудование"),
                    Field(equipment, "model", "Модель"),
                    Field(equipment, "inventory_number", "Инвентарный номер"),
                    Field(equipment, "serial_number", "Заводской номер"),
                    Field(equipment, "manufacturer", "Производитель"),
                    Field(equipment, "commissioned_on", "Дата ввода")
                }.Where(line => line.Length > 0)),
                url = equipment.TryGetValue("passport_url", out var passportUrl) ? passportUrl : null
            };
            var rows = await c.Db.Query("SELECT id,equipment_id,title,body,created_by,created_at FROM equipment_documents WHERE equipment_id=$1 ORDER BY created_at,id", c.Id);
            return new object[] { passport }.Concat(rows.Select(DocumentWire));
        });
        api.Map(g, "POST", "/equipment/{item_id}/documents", async c =>
        {
            c.Require("admin", "engineer", "master");
            c.Body.Allowed("title body");
            await Domain.Equipment(c, c.Id, true);
            var row = await c.Db.Insert("equipment_documents", new Row
            {
                ["equipment_id"] = c.Id,
                ["title"] = c.Body.Text("title", true, 300),
                ["body"] = c.Body.Text("body", true, 5000),
                ["created_by"] = c.User["id"]
            });
            return DocumentWire(row);
        }, status: 201);
        api.Map(g, "POST", "/equipment", async c => { c.Require("admin", "engineer"); var data = EquipmentData(c.Body); data["created_by"] = c.User["id"]; data["updated_by"] = c.User["id"]; var row = await c.Db.Insert("equipment", data); c.Emit("equipment", row.Str("id"), row.Str("status")); return Wire.Of(row, "equipment"); }, status: 201, idempotent: true);
        api.Map(g, "PUT", "/equipment/{item_id}", async c =>
        {
            c.Require("admin", "engineer");
            c.Body.Allowed(EquipmentFields);
            Domain.NonEmpty(c.Body);
            var old = await Domain.Equipment(c, c.Id, true);
            var data = EquipmentData(Domain.Merge(c.Body, old, "equipment", EquipmentFields.Split(' ')));
            data["updated_by"] = c.User["id"];
            if ((string?)data["status"] == "decommissioned" && await c.Db.One("SELECT id FROM work_orders WHERE equipment_id=$1 AND status NOT IN('closed','cancelled') LIMIT 1", c.Id) is not null)
                throw new ApiError(409, "Есть незакрытые заявки");
            var updated = await c.Db.Update("equipment", c.Id, data);
            c.Emit("equipment", c.Id, updated!.Str("status"));
            return Wire.Of(updated, "equipment");
        });
        api.Map(g, "DELETE", "/equipment/{item_id}", async c =>
        {
            c.Require("admin", "engineer");
            await Domain.Equipment(c, c.Id, true);
            if (await c.Db.One("SELECT id FROM work_orders WHERE equipment_id=$1 UNION ALL SELECT id FROM schedules WHERE equipment_id=$1 LIMIT 1", c.Id) is not null)
                throw new ApiError(409, "Оборудование имеет связанные заявки или график");
            await c.Db.Update("equipment", c.Id, new Row { ["deleted_at"] = Json.Now, ["updated_by"] = c.User["id"] });
            c.Emit("equipment", c.Id, "deleted");
            return new
            {
                id = c.Id
            };
        });
        api.Map(g, "GET", "/maintenance-types", async c =>
        {
            var rows = c.Q("isActive") is null ? await c.Db.Query("SELECT * FROM maintenance_types ORDER BY code") : await c.Db.Query("SELECT * FROM maintenance_types WHERE active=$1 ORDER BY code", Domain.Flag(c.Q("isActive")));
            return rows.Select(x => Wire.Of(x));
        });
        api.Map(g, "GET", "/maintenance-types/{item_id}", async c =>
        {
            var row = await c.Db.One("SELECT * FROM maintenance_types WHERE id=$1", c.Id) ?? throw new ApiError(404, "Вид ТО не найден");
            return Wire.Of(row);
        });
        api.Map(g, "POST", "/maintenance-types", async c => { c.Require("admin", "engineer"); return Wire.Of(await c.Db.Insert("maintenance_types", TypeData(c.Body))); }, status: 201);
        api.Map(g, "PUT", "/maintenance-types/{item_id}", c => TypeUpdate(c, false));
        api.Map(g, "DELETE", "/maintenance-types/{item_id}", c => TypeUpdate(c, true));
        api.Map(g, "GET", "/materials", async c =>
        {
            var f = new Filter();
            f.Add("active");
            var q = Domain.Search(c);
            if (q != "")
                f.Add("name ILIKE ? OR code ILIKE ? OR location ILIKE ?", "%" + q + "%", "%" + q + "%", "%" + q + "%");
            if (Domain.Flag(c.Q("lowStock")))
                f.Add("quantity<=min_quantity");
            return (await c.Db.Query("SELECT * FROM materials WHERE " + f + " ORDER BY code", f.Args.ToArray())).Select(x => Wire.Of(x));
        });
        api.Map(g, "POST", "/materials", async c => { c.Require("admin", "engineer"); return Wire.Of(await c.Db.Insert("materials", MaterialData(c.Body))); }, status: 201, idempotent: true);
        api.Map(g, "PUT", "/materials/{item_id}", async c =>
        {
            c.Require("admin", "engineer");
            c.Body.Allowed(MaterialFields);
            Domain.NonEmpty(c.Body);
            var old = await c.Db.One("SELECT * FROM materials WHERE id=$1 FOR UPDATE", c.Id) ?? throw new ApiError(404, "Материал не найден");
            return Wire.Of(await c.Db.Update("materials", c.Id, MaterialData(Domain.Merge(c.Body, old, "", MaterialFields.Split(' ')))));
        });
        api.Map(g, "GET", "/materials/{item_id}", async c =>
        {
            var old = await c.Db.One("SELECT * FROM materials WHERE id=$1", c.Id) ?? throw new ApiError(404, "Материал не найден");
            var f = new Filter();
            Domain.OrderScope(c, f);
            f.Add("u.material_id=?", c.Id);
            return new
            {
                material = Wire.Of(old),
                usages = (await c.Db.Query("SELECT u.* FROM material_usages u JOIN work_orders w ON w.id=u.work_order_id WHERE " + f + " ORDER BY u.created_at DESC LIMIT 200", f.Args.ToArray())).Select(x => Wire.Of(x, "usage"))
            };
        });
    }
    private static async Task<object?> TypeUpdate(Call c, bool deactivate)
    {
        c.Require("admin", "engineer");
        c.Body.Allowed(TypeFields);
        if (!deactivate)
            Domain.NonEmpty(c.Body);
        var old = await c.Db.One("SELECT * FROM maintenance_types WHERE id=$1 FOR UPDATE", c.Id) ?? throw new ApiError(404, "Вид ТО не найден");
        var b = Domain.Merge(c.Body, old, "", TypeFields.Split(' '));
        if (deactivate)
            b["isActive"] = false;
        var data = TypeData(b);
        if (!(bool)data["active"]! && await c.Db.One("SELECT id FROM schedules WHERE maintenance_type_id=$1 AND status NOT IN('completed','cancelled') LIMIT 1", c.Id) is not null)
            throw new ApiError(409, "Есть активные записи графика");
        return Wire.Of(await c.Db.Update("maintenance_types", c.Id, data));
    }
    private static async Task<object?> EquipmentDetail(Call c)
    {
        var e = await Domain.Equipment(c, c.Id);
        var f = new Filter();
        Domain.OrderScope(c, f);
        f.Add("w.equipment_id=?", c.Id);
        var orders = await c.Db.Query("SELECT w.* FROM work_orders w WHERE " + f + " ORDER BY w.created_at DESC", f.Args.ToArray());
        var schedule = await c.Db.Query("SELECT s.*,mt.name maintenance_type_name,b.code brigade_code FROM schedules s JOIN maintenance_types mt ON mt.id=s.maintenance_type_id LEFT JOIN brigades b ON b.id=s.brigade_id WHERE s.equipment_id=$1 ORDER BY s.planned_date DESC,s.id", c.Id);
        var history = await c.Db.Query("SELECT id,new_data->>'status' status,created_at FROM audit_log WHERE entity='equipment' AND entity_id=$1 AND new_data->>'status' IS DISTINCT FROM old_data->>'status' ORDER BY id", c.Id);
        var ws = await c.Db.One("SELECT id,code short_name,name FROM workshops WHERE id=$1", e["workshop_id"]);
        var hours = await c.Db.One("SELECT equipment_downtime_hours($1,'1900-01-01'::timestamptz,now()) n", c.Id);
        return new
        {
            equipment = Wire.Of(e, "equipment"),
            workshop = Wire.Of(ws),
            history = history.Select(x => new { id = x["id"]!.ToString(), equipmentId = c.Id, status = Wire.State(x.Str("status")), changedAt = x["created_at"] }),
            workOrders = orders.Select(x => Wire.Of(x, "order")),
            schedule = schedule.Select(x => Wire.Of(x, "schedule")),
            totalDowntimeHours = hours!.Num("n")
        };
    }
    private static object DocumentWire(Row row)
    {
        var wire = Wire.Of(row);
        wire["url"] = null;
        return wire;
    }
}
