using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Toir.Api;

public sealed class Filter
{
    public List<object?> Args { get; } = [];
    private readonly List<string> parts = [];
    public string Param(object? value)
    {
        Args.Add(value);
        return "$" + Args.Count;
    }
    public void Add(string sql, params object?[] values)
    {
        var index = 0;
        parts.Add(Regex.Replace(sql, @"\?", _ => Param(values[index++])));
    }
    public void In(string field, IEnumerable<string> values, string[]? allowed = null)
    {
        var selected = values.ToArray();
        if (selected.Length == 0)
            return;
        if (allowed is not null && selected.Any(v => !allowed.Contains(v)))
            throw new ApiError(400, "Недопустимый фильтр");
        Add(field + "=ANY(?)", (object)selected);
    }
    public override string ToString() => parts.Count == 0 ? "TRUE" : string.Join(" AND ", parts.Select(x => "(" + x + ")"));
}

public static class Domain
{
    public const string OrderJoin = "FROM work_orders w JOIN equipment e ON e.id=w.equipment_id LEFT JOIN brigades b ON b.id=w.brigade_id JOIN users u ON u.id=w.created_by";
    public const string OrderSelect = "SELECT w.*,e.workshop_id,e.name equipment_name,e.model equipment_model,b.code brigade_code,u.full_name created_by_name";
    public static void EquipmentScope(Call c, Filter f, string alias = "e")
    {
        if (c.User.Str("role") == "master")
            f.Add(alias + ".workshop_id=?", c.User["workshop_id"]);
        if (c.User.Str("role") == "brigade_member")
            f.Add("(EXISTS(SELECT 1 FROM work_orders sw WHERE sw.equipment_id=" + alias + ".id AND sw.brigade_id=?)" +
                " OR EXISTS(SELECT 1 FROM schedules ss WHERE ss.equipment_id=" + alias + ".id AND ss.brigade_id=? AND ss.status<>'cancelled'))",
                c.User["brigade_id"], c.User["brigade_id"]);
    }
    public static void OrderScope(Call c, Filter f, string alias = "w")
    {
        if (c.User.Str("role") == "master")
            f.Add("EXISTS(SELECT 1 FROM equipment se WHERE se.id=" + alias + ".equipment_id AND se.workshop_id=?)", c.User["workshop_id"]);
        if (c.User.Str("role") == "brigade_member")
            f.Add(alias + ".brigade_id=?", c.User["brigade_id"]);
    }
    public static void WorkshopFilter(Call c, Filter f, string column = "e.workshop_id") => f.In(column, c.Csv("workshopId").Concat(c.Csv("workshopIds")));
    public static async Task<Row> Equipment(Call c, string id, bool locked = false)
    {
        var f = new Filter();
        EquipmentScope(c, f);
        f.Add("e.id=? AND e.deleted_at IS NULL", id);
        return await c.Db.One("SELECT e.* FROM equipment e WHERE " + f + (locked ? " FOR UPDATE" : ""), f.Args.ToArray()) ?? throw new ApiError(404, "Оборудование не найдено");
    }
    public static async Task<Row> Order(Call c, string id, bool locked = false)
    {
        var f = new Filter();
        OrderScope(c, f);
        f.Add("w.id=?", id);
        return await c.Db.One("SELECT w.* FROM work_orders w WHERE " + f + (locked ? " FOR UPDATE" : ""), f.Args.ToArray()) ?? throw new ApiError(404, "Заявка не найдена");
    }
    public static async Task<Dictionary<string, object?>> OrderWire(Call c, string id) => Wire.Of((await c.Db.One(OrderSelect + " " + OrderJoin + " WHERE w.id=$1", id))!, "order");
    public static async Task Brigade(Call c, Row equipment, string? id)
    {
        if (id is null)
            return;
        var b = await c.Db.One("SELECT * FROM brigades WHERE id=$1 AND active", id);
        if (b is null || b["workshop_id"] is not null && b.Str("workshop_id") != equipment.Str("workshop_id"))
            throw new ApiError(409, "Бригада недоступна для этого цеха");
    }
    public static async Task<object> Page(Call c, string select, string from, Filter f, string order, string entity = "")
    {
        var (page, size) = c.Paging();
        var count = await c.Db.One("SELECT count(*) n " + from + " WHERE " + f, f.Args.ToArray());
        var p = f.Param(size);
        var offset = f.Param((page - 1) * size);
        var rows = await c.Db.Query(select + " " + from + " WHERE " + f + " ORDER BY " + order + " LIMIT " + p + " OFFSET " + offset, f.Args.ToArray());
        return new
        {
            items = rows.Select(x => Wire.Of(x, entity)),
            total = count!.Num("n"),
            page,
            pageSize = size
        };
    }
    public static JsonObject Merge(JsonObject body, Row old, string entity, params string[] allowed)
    {
        var oldJson = Json.Object(Wire.Of(old, entity));
        var result = new JsonObject();
        foreach (var key in allowed)
        if (oldJson.TryGetPropertyValue(key, out var v))
            result[key] = v?.DeepClone();
        foreach (var (key, v) in body)
            result[key] = v?.DeepClone();
        return result;
    }
    public static void NonEmpty(JsonObject b)
    {
        if (b.Count == 0)
            throw new ApiError(400, "Нет полей для изменения");
    }
    public static string Search(Call c, string key = "search")
    {
        var s = c.Q(key)?.Trim() ?? "";
        if (s.Length > 200)
            throw new ApiError(400, "Поиск: максимум 200 символов");
        return s;
    }
    public static bool Flag(string? s) => s?.ToLowerInvariant() switch { null or "false" or "0" => false, "true" or "1" => true, _ => throw new ApiError(400, "Ожидается true/false или 1/0") };
    public static async Task Notify(Call c, Row w, string text)
    {
        var users = await c.Db.Query("SELECT id FROM users WHERE active AND (id=$1 OR (brigade_id=$2 AND role='brigade_member') OR (role='master' AND workshop_id=(SELECT workshop_id FROM equipment WHERE id=$3)))", w["created_by"], w["brigade_id"], w["equipment_id"]);
        foreach (var u in users)
        {
            var notification = await c.Db.Insert("notifications", new Row { ["user_id"] = u["id"], ["message"] = text, ["entity_id"] = w["id"] });
            c.Emit("notification", notification.Str("id"), "created");
        }
    }
}
