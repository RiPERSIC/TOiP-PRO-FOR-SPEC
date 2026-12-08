using System.Globalization;

namespace Toir.Api;

/// <summary>
/// Server-side preview for the desktop report screen. Returns the same data
/// that the downloadable report uses, but as a compact JSON table plus a
/// series for a simple chart.
/// </summary>
public static class Reports
{
    private sealed record Column(string Key, string Label, string Type);
    private sealed record Series(string Label, double Value);

    public static void Map(Api api, RouteGroupBuilder g)
    {
        api.Map(g, "POST", "/reports/preview", Preview);
    }

    private static async Task<object?> Preview(Call c)
    {
        c.Require("admin", "manager", "engineer", "master");
        c.Body.Allowed("type dateFrom dateTo workshopId equipmentId format");
        var type = c.Body.Text("type", true, 30)!.ToLowerInvariant();
        if (type is not ("requests" or "downtime" or "materials" or "schedule"))
            throw new ApiError(400, "type: requests, downtime, materials или schedule");
        if (c.Body.Text("format", false, 10) is string format && format is not ("json" or "pdf" or "csv" or "xlsx"))
            throw new ApiError(400, "format: json, pdf, csv или xlsx");
        var (from, to) = Period(c);
        return type switch
        {
            "requests" => await Requests(c, from, to),
            "downtime" => await Downtime(c, from, to),
            "materials" => await Materials(c, from, to),
            _ => await Schedule(c, from, to)
        };
    }

    private static (DateTime from, DateTime to) Period(Call c)
    {
        var from = c.Body.Text("dateFrom", true, 40)!;
        var to = c.Body.Text("dateTo", true, 40)!;
        var a = Analytics.Boundary(from);
        var b = Analytics.Boundary(to, true);
        if (b <= a || (b - a).TotalDays > 1097)
            throw new ApiError(400, "Период: начало раньше конца; максимум 3 года");
        return (a, b);
    }

    private static async Task<Filter> EquipmentScope(Call c)
    {
        var f = new Filter();
        Domain.EquipmentScope(c, f, "e");
        if (c.Body.Text("workshopId", false, 80) is string workshop)
        {
            if (await c.Db.One("SELECT id FROM workshops WHERE id=$1", workshop) is null)
                throw new ApiError(400, "Цех не найден");
            if (c.User.Str("role") == "master" && workshop != c.User.Str("workshop_id"))
                throw new ApiError(403, "Чужой цех");
            f.Add("e.workshop_id=?", workshop);
        }
        if (c.Body.Text("equipmentId", false, 80) is string equipment)
        {
            await Domain.Equipment(c, equipment);
            f.Add("e.id=?", equipment);
        }
        return f;
    }

    private static object Table(string title, Column[] columns, IEnumerable<object> rows,
        IEnumerable<Series> series, IEnumerable<(string label, object value)> summary) => new
    {
        title,
        columns,
        rows,
        series,
        summary = summary.Select(x => new { label = x.label, value = x.value })
    };

    private static async Task<object> Requests(Call c, DateTime from, DateTime to)
    {
        var f = await EquipmentScope(c);
        f.Add("w.created_at>=? AND w.created_at<?", from, to);
        var rows = await c.Db.Query(
            "SELECT w.status,w.type,w.priority,count(*) n FROM work_orders w JOIN equipment e ON e.id=w.equipment_id WHERE " + f +
            " GROUP BY w.status,w.type,w.priority", f.Args.ToArray());
        var total = rows.Sum(x => x.Num("n"));
        var byStatus = rows.GroupBy(x => x.Str("status")).Select(g => new
        {
            status = Wire.State(g.Key),
            count = g.Sum(x => x.Num("n"))
        }).OrderByDescending(x => x.count).ToArray();
        var byType = rows.GroupBy(x => x.Str("type")).Select(g => new
        {
            type = g.Key,
            count = g.Sum(x => x.Num("n"))
        }).OrderByDescending(x => x.count).ToArray();
        var byPriority = rows.GroupBy(x => x.Str("priority")).Select(g => new
        {
            priority = g.Key,
            count = g.Sum(x => x.Num("n"))
        }).OrderByDescending(x => x.count).ToArray();
        var active = rows.Where(x => Analytics.Active.Contains(x.Str("status"))).Sum(x => x.Num("n"));
        var result = byStatus.Select(x => (object)new
        {
            status = x.status,
            count = x.count,
            share = Analytics.Pct((double)x.count, (double)total),
            active = Analytics.Active.Contains(x.status) ? "да" : "нет"
        }).ToArray();
        var series = byStatus.Select(x => new Series("Статус: " + StatusLabel(x.status), (double)x.count))
            .Concat(byType.Select(x => new Series("Тип: " + TypeLabel(x.type), (double)x.count)))
            .Concat(byPriority.Select(x => new Series("Приоритет: " + PriorityLabel(x.priority), (double)x.count)));
        return Table("Сводка по заявкам", [
            new("status", "Статус", "string"),
            new("count", "Количество", "number"),
            new("share", "Доля, %", "number"),
            new("active", "В работе", "string")
        ], result, series,
            [("Всего заявок", total), ("В работе", active), ("Статусов", byStatus.Length), ("Типов", byType.Length), ("Приоритетов", byPriority.Length)]);
    }

    private static string StatusLabel(string value) => value switch
    {
        "created" => "Создана",
        "assigned" => "Назначена",
        "in_progress" => "В работе",
        "awaiting_parts" => "Ожидает материалы",
        "completed" => "Выполнена",
        "closed" => "Закрыта",
        "canceled" or "cancelled" => "Отменена",
        _ => value
    };

    private static string TypeLabel(string value) => value switch
    {
        "planned" => "Плановая",
        "emergency" => "Аварийная",
        "current" => "Текущая",
        _ => value
    };

    private static string PriorityLabel(string value) => value switch
    {
        "low" => "Низкий",
        "medium" => "Средний",
        "high" => "Высокий",
        "critical" => "Критический",
        _ => value
    };

    private static async Task<object> Downtime(Call c, DateTime from, DateTime to)
    {
        var f = await EquipmentScope(c);
        f.Add("w.actual_start IS NOT NULL AND w.actual_start<? AND (w.actual_end IS NULL OR w.actual_end>=?)", to, from);
        var orders = await c.Db.Query(
            "SELECT w.*,e.workshop_id,e.name equipment_name,e.inventory_number,e.model FROM work_orders w JOIN equipment e ON e.id=w.equipment_id WHERE " + f +
            " ORDER BY w.actual_start", f.Args.ToArray());
        var grouped = orders.GroupBy(x => x.Str("equipment_id")).Select(g =>
        {
            var name = g.First().Str("equipment_name");
            var inventory = g.First().Str("inventory_number");
            var workshop = g.First().Str("workshop_id");
            var hours = g.Sum(x => Analytics.Hours(x, from, to));
            return new { equipment = inventory + " · " + name, workshop, hours = Math.Round(hours, 2) };
        }).Where(x => x.hours > 0).OrderByDescending(x => x.hours).ToArray();
        var total = grouped.Sum(x => x.hours);
        var top = grouped.Take(10).ToArray();
        return Table("Анализ простоев", [
            new("equipment", "Оборудование", "string"),
            new("workshop", "Цех", "string"),
            new("hours", "Часы простоя", "number"),
            new("share", "Доля, %", "number")
        ], top.Select(x => (object)new { x.equipment, x.workshop, x.hours, share = Analytics.Pct(x.hours, total) }),
            top.Take(5).Select(x => new Series(x.equipment, x.hours)),
            [("Всего часов", Math.Round(total, 2)), ("Единиц с простоями", grouped.Length), ("Среднее, ч", grouped.Length == 0 ? 0 : Math.Round(total / grouped.Length, 2))]);
    }

    private static async Task<object> Materials(Call c, DateTime from, DateTime to)
    {
        var f = await EquipmentScope(c);
        f.Add("w.created_at>=? AND w.created_at<?", from, to);
        var rows = await c.Db.Query(
            "SELECT m.id,m.code,m.name,m.unit,sum(u.quantity) qty," +
            "sum(u.quantity*coalesce(nullif(u.unit_price,0),m.price)) cost " +
            "FROM material_usages u JOIN materials m ON m.id=u.material_id " +
            "JOIN work_orders w ON w.id=u.work_order_id JOIN equipment e ON e.id=w.equipment_id WHERE " + f +
            " GROUP BY m.id,m.code,m.name,m.unit ORDER BY cost DESC,m.code", f.Args.ToArray());
        var total = rows.Sum(x => x.Num("cost"));
        var top = rows.Take(20).ToArray();
        return Table("Расход материалов", [
            new("code", "Код", "string"),
            new("name", "Материал", "string"),
            new("unit", "Ед.", "string"),
            new("quantity", "Количество", "number"),
            new("cost", "Стоимость, ₽", "number"),
            new("share", "Доля бюджета, %", "number")
        ], top.Select(x => (object)new
        {
            code = x.Str("code"),
            name = x.Str("name"),
            unit = x.Str("unit"),
            quantity = x.Num("qty"),
            cost = Math.Round(x.Num("cost"), 2),
            share = Analytics.Pct((double)x.Num("cost"), (double)total)
        }), top.Take(5).Select(x => new Series(x.Str("name"), (double)x.Num("cost"))),
            [("Общая стоимость, ₽", Math.Round(total, 2)), ("Позиций", rows.Count)]);
    }

    private static async Task<object> Schedule(Call c, DateTime from, DateTime to)
    {
        var f = await EquipmentScope(c);
        var fromDay = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(from, Json.Moscow));
        var toDay = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(to.AddTicks(-1), Json.Moscow));
        f.Add("sc.planned_date>=? AND sc.planned_date<=?", fromDay, toDay);
        var rows = await c.Db.Query(
            "SELECT mt.code,mt.name,count(*) planned," +
            "count(*) FILTER (WHERE sc.status='completed') done," +
            "count(*) FILTER (WHERE sc.planned_date<CURRENT_DATE AND sc.status NOT IN('completed','cancelled')) overdue " +
            "FROM schedules sc JOIN maintenance_types mt ON mt.id=sc.maintenance_type_id " +
            "JOIN equipment e ON e.id=sc.equipment_id WHERE " + f +
            " GROUP BY mt.code,mt.name ORDER BY mt.code", f.Args.ToArray());
        var planned = rows.Sum(x => x.Num("planned"));
        var done = rows.Sum(x => x.Num("done"));
        return Table("Выполнение графика ТО", [
            new("maintenanceType", "Вид ТО", "string"),
            new("planned", "Запланировано", "number"),
            new("completed", "Выполнено", "number"),
            new("percent", "Выполнение, %", "number"),
            new("overdue", "Просрочено", "number")
        ], rows.Select(x => (object)new
        {
            maintenanceType = x.Str("code") + " · " + x.Str("name"),
            planned = x.Num("planned"),
            completed = x.Num("done"),
            percent = Analytics.Pct((double)x.Num("done"), (double)x.Num("planned")),
            overdue = x.Num("overdue")
        }), rows.SelectMany(x => new[]
        {
            new Series(x.Str("code") + " — план", (double)x.Num("planned")),
            new Series(x.Str("code") + " — факт", (double)x.Num("done"))
        }),
            [("План", planned), ("Выполнено", done), ("Выполнение, %", Analytics.Pct((double)done, (double)planned)),
             ("Просрочено", rows.Sum(x => x.Num("overdue")))]);
    }
}
