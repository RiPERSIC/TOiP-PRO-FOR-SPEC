using System.Text.Json.Nodes;

namespace Toir.Api;

public static class Schedules
{
    const string Fields = "equipmentId maintenanceTypeId plannedDate brigadeId status note";
    const string Select = "SELECT sc.*,e.name equipment_name,e.model equipment_model,e.inventory_number equipment_inventory_number,e.workshop_id,mt.name maintenance_type_name,b.code brigade_code";
    const string Join = "FROM schedules sc JOIN equipment e ON e.id=sc.equipment_id JOIN maintenance_types mt ON mt.id=sc.maintenance_type_id LEFT JOIN brigades b ON b.id=sc.brigade_id";
    public static void Map(Api api, RouteGroupBuilder g)
    {
        api.Map(g, "GET", "/maintenance-schedule", c => List(c, null));
        api.Map(g, "GET", "/maintenance-schedule/upcoming", c => List(c, "upcoming"));
        api.Map(g, "GET", "/maintenance-schedule/overdue", c => List(c, "overdue"));
        api.Map(g, "GET", "/maintenance-schedule/{item_id}", Detail);
        api.Map(g, "POST", "/maintenance-schedule", c => Write(c, false), status: 201, idempotent: true);
        api.Map(g, "PUT", "/maintenance-schedule/{item_id}", c => Write(c, true));
        api.Map(g, "DELETE", "/maintenance-schedule/{item_id}", async c =>
        {
            c.Require("admin", "engineer", "master");
            var row = await Get(c, true);
            if (row.Str("status") is "completed" or "cancelled" || await c.Db.One("SELECT id FROM work_orders WHERE schedule_id=$1 AND status<>'cancelled'", c.Id) is not null)
                throw new ApiError(409, "Запись связана с заявкой или завершена");
            await c.Db.Update("schedules", c.Id, new Row { ["status"] = "cancelled", ["cancel_reason"] = "Отмена пользователем" });
            return new
            {
                id = c.Id
            };
        });
        api.Map(g, "POST", "/maintenance-schedule/{item_id}/create-request", CreateRequest, status: 201, idempotent: true);
    }
    private static async Task<Row> Get(Call c, bool locked = false)
    {
        var row = await c.Db.One("SELECT * FROM schedules WHERE id=$1" + (locked ? " FOR UPDATE" : ""), c.Id) ?? throw new ApiError(404, "Запись графика не найдена");
        await Domain.Equipment(c, row.Str("equipment_id"));
        if (c.User.Str("role") == "brigade_member" && row.Str("brigade_id") != c.User.Str("brigade_id"))
            throw new ApiError(404, "Запись графика не найдена");
        return row;
    }
    private static async Task<object?> Detail(Call c)
    {
        await Get(c);
        var row = await c.Db.One(Select + " " + Join + " WHERE sc.id=$1", c.Id) ?? throw new ApiError(404, "Запись графика не найдена");
        return Wire.Of(row, "schedule");
    }
    private static async Task<object?> Write(Call c, bool edit)
    {
        c.Require("admin", "engineer", "master");
        c.Body.Allowed(edit ? "equipmentId maintenanceTypeId plannedDate brigadeId note" : Fields);
        if (edit)
            Domain.NonEmpty(c.Body);
        var body = c.Body;
        if (edit)
        {
            var old = await Get(c, true);
            if (await c.Db.One("SELECT id FROM work_orders WHERE schedule_id=$1", c.Id) is not null)
                throw new ApiError(409, "Из графика уже создана заявка");
            body = Domain.Merge(c.Body, old, "schedule", Fields.Split(' '));
        }
        var eid = body.Text("equipmentId", true, 80)!;
        var mt = body.Text("maintenanceTypeId", true, 80)!;
        var date = body.Date("plannedDate", true)!.Value;
        if (date < Json.Today)
            throw new ApiError(400, "Плановая дата уже прошла");
        var equipment = await Domain.Equipment(c, eid, true);
        if (equipment.Str("status") == "decommissioned")
            throw new ApiError(409, "Оборудование списано");
        if (await c.Db.One("SELECT id FROM maintenance_types WHERE id=$1 AND active", mt) is null)
            throw new ApiError(400, "Вид ТО недоступен");
        var brigade = body.Text("brigadeId", false, 80);
        await Domain.Brigade(c, equipment, brigade);
        if (!edit)
            body.Enum("status", "planned assigned", "planned");
        var data = new Row { ["equipment_id"] = eid, ["maintenance_type_id"] = mt, ["planned_date"] = date, ["brigade_id"] = brigade, ["status"] = brigade is null ? "planned" : "assigned", ["note"] = body.Text("note", false, 1000) };
        return Wire.Of(edit ? await c.Db.Update("schedules", c.Id, data) : await c.Db.Insert("schedules", data), "schedule");
    }
    public static async Task<object?> List(Call c, string? mode)
    {
        var f = new Filter();
        Domain.EquipmentScope(c, f);
        Domain.WorkshopFilter(c, f);
        f.Add("e.deleted_at IS NULL");
        if (c.User.Str("role") == "brigade_member")
            f.Add("sc.brigade_id=?", c.User["brigade_id"]);
        f.In("sc.equipment_id", c.Csv("equipmentId"));
        f.In("sc.maintenance_type_id", c.Csv("maintenanceTypeId"));
        var status = c.Csv("status");
        if (status.Contains("overdue"))
            mode = "overdue";
        else
        {
            if (status.Any(x => !new[] { "planned", "assigned", "in_progress", "done", "canceled" }.Contains(x)))
                throw new ApiError(400, "Некорректный статус графика");
            f.In("sc.status", status.Select(x => x switch { "done" => "completed", "canceled" => "cancelled", _ => x }));
        }
        foreach (var key in new[] { "from", "to" })
        if (c.Q(key) is string date)
        {
            if (!DateOnly.TryParseExact(date[..Math.Min(10, date.Length)], "yyyy-MM-dd", out var d))
                throw new ApiError(400, "Некорректная дата графика");
            f.Add("sc.planned_date" + (key == "from" ? ">=" : "<=") + "?", d);
        }
        var q = Domain.Search(c);
        if (q != "")
            f.Add("e.name ILIKE ? OR e.model ILIKE ? OR e.inventory_number ILIKE ?", "%" + q + "%", "%" + q + "%", "%" + q + "%");
        if (mode == "upcoming")
        {
            if (!int.TryParse(c.Q("days") ?? "7", out var days) || days is < 0 or > 365)
                throw new ApiError(400, "days от 0 до 365");
            f.Add("sc.planned_date BETWEEN CURRENT_DATE AND CURRENT_DATE+? AND sc.status NOT IN('completed','cancelled')", days);
        }
        if (mode == "overdue")
            f.Add("sc.planned_date<CURRENT_DATE AND sc.status NOT IN('completed','cancelled')");
        var sorts = new Dictionary<string, string>
        {
            ["plannedDate"] = "sc.planned_date",
            ["status"] = "sc.status",
            ["equipment"] = "e.name",
            ["maintenanceType"] = "mt.name",
            ["brigade"] = "b.code"
        };
        var sortBy = c.Q("sortBy");
        var sortDir = c.Q("sortDir");
        if (sortDir is not null && sortDir is not ("asc" or "desc"))
            throw new ApiError(400, "sortDir: asc или desc");
        if (sortBy is not null && !sorts.ContainsKey(sortBy))
            throw new ApiError(400, "Некорректное поле сортировки: sortBy");
        var order = sortBy is null && sortDir is null ? "sc.planned_date" : sorts.GetValueOrDefault(sortBy ?? "plannedDate", "sc.planned_date") + " " + (sortDir ?? "asc");
        if (mode is null)
            return await Domain.Page(c, Select, Join, f, order + ",sc.id", "schedule");
        var rows = await c.Db.Query(Select + " " + Join + " WHERE " + f + " ORDER BY " + order + ",sc.id LIMIT 10000", f.Args.ToArray());
        return rows.Select(x => { var w = Wire.Of(x, "schedule"); if (mode == "overdue") w["status"] = "overdue"; return w; });
    }
    private static async Task<object?> CreateRequest(Call c)
    {
        c.Require("admin", "engineer", "master");
        var sc = await Get(c, true);
        var e = await Domain.Equipment(c, sc.Str("equipment_id"));
        if (sc.Str("status") is "completed" or "cancelled" || e.Str("status") == "decommissioned")
            throw new ApiError(409, "Запись недоступна");
        if (await c.Db.One("SELECT id FROM work_orders WHERE schedule_id=$1", c.Id) is not null)
            throw new ApiError(409, "Заявка уже создана");
        var mt = await c.Db.One("SELECT * FROM maintenance_types WHERE id=$1 AND active", sc["maintenance_type_id"]) ?? throw new ApiError(409, "Вид ТО недоступен");
        var norm = await c.Db.One("SELECT duration_hours FROM maintenance_norms WHERE equipment_id=$1 AND maintenance_type_id=$2", e["id"], mt["id"]);
        var planned = TimeZoneInfo.ConvertTimeToUtc(sc.Day("planned_date").ToDateTime(new TimeOnly(8)), Json.Moscow);
        var start = planned > Json.Now.AddMinutes(1) ? planned : Json.Now.AddMinutes(1);
        var w = await c.Db.Insert("work_orders", new Row
        {
            ["equipment_id"] = e["id"],
            ["maintenance_type_id"] = mt["id"],
            ["schedule_id"] = sc["id"],
            ["created_by"] = c.User["id"],
            ["type"] = "planned",
            ["priority"] = "medium",
            ["description"] = "Плановое ТО по графику: " + mt.Str("code"),
            ["planned_start"] = start,
            ["planned_end"] = start.AddHours((double)(norm ?? mt).Num("duration_hours"))
        });
        if (sc["brigade_id"] is string b)
        {
            await Domain.Brigade(c, e, b);
            await c.Db.Update("work_orders", w.Str("id"), new Row { ["status"] = "assigned", ["brigade_id"] = b });
            if (sc.Str("status") == "planned")
                await c.Db.Update("schedules", c.Id, new Row { ["status"] = "assigned" });
        }
        c.Emit("work_order", w.Str("id"), sc["brigade_id"] is null ? "created" : "assigned");
        return await Domain.OrderWire(c, w.Str("id"));
    }
}
