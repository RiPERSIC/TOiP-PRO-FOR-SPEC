using System.Globalization;
using System.Text.Json.Nodes;

namespace Toir.Api;

public sealed record DataSet(List<Row> Equipment, List<Row> Orders, List<Row> Schedules);

public static class Analytics
{
    public static readonly string[] Active = ["created", "assigned", "in_progress", "awaiting_parts"];
    public static DateTime Boundary(string s, bool end = false)
    {
        if (s.Length == 10 && DateOnly.TryParseExact(s, "yyyy-MM-dd", out var date))
            return TimeZoneInfo.ConvertTimeToUtc((end ? date.AddDays(1) : date).ToDateTime(TimeOnly.MinValue), Json.Moscow);
        var b = new JsonObject { ["date"] = s };
        var instant = b.Instant("date") ?? throw new ApiError(400, "Некорректная дата");
        return end ? instant.AddTicks(10) : instant;
    }
    public static (DateTime start, DateTime end) Period(Call c, string fallback = "month")
    {
        var today = Json.Today;
        DateOnly start, end;
        switch (c.Q("period") ?? fallback)
        {
            case "day":
                start = today;
                end = today.AddDays(1);
                break;
            case "week":
                start = today.AddDays(-6);
                end = today.AddDays(1);
                break;
            case "month":
                start = new(today.Year, today.Month, 1);
                end = start.AddMonths(1);
                break;
            case "quarter":
                start = new(today.Year, (today.Month - 1) / 3 * 3 + 1, 1);
                end = start.AddMonths(3);
                break;
            case "year":
                start = new(today.Year, 1, 1);
                end = start.AddYears(1);
                break;
            default:
                throw new ApiError(400, "Некорректный period");
        }
        var a = c.Q("from") is string from ? Boundary(from) : Boundary(start.ToString("yyyy-MM-dd"));
        var b = c.Q("to") is string to ? Boundary(to, true) : Boundary(end.ToString("yyyy-MM-dd"));
        if (b <= a || (b - a).TotalDays > 1097)
            throw new ApiError(400, "Период: начало раньше конца; максимум 3 года");
        return (a, b);
    }
    private static async Task<List<Row>> Bounded(Db db, string query, params object?[] values)
    {
        var rows = await db.Query(query + " LIMIT 50001", values);
        if (rows.Count > 50000)
            throw new ApiError(400, "Слишком большой отчёт; уменьшите период или выберите цех");
        return rows;
    }
    public static async Task<DataSet> Load(Call c)
    {
        var ef = new Filter();
        Domain.EquipmentScope(c, ef);
        Domain.WorkshopFilter(c, ef);
        ef.Add("e.deleted_at IS NULL");
        var eq = await Bounded(c.Db, "SELECT e.* FROM equipment e WHERE " + ef + " ORDER BY e.id", ef.Args.ToArray());
        var ids = eq.Select(x => x.Str("id")).ToArray();
        var wf = new Filter();
        Domain.OrderScope(c, wf);
        wf.Add("e.id=ANY(?)", (object)ids);
        var type = c.Q("workOrderType") ?? c.Q("type");
        if (type is not null && type != "all")
            wf.In("w.type", type.Split(','), ["planned", "current", "emergency"]);
        wf.In("w.equipment_id", c.Csv("equipmentId"));
        var orders = await Bounded(c.Db, "SELECT w.*,e.workshop_id,e.name equipment_name,e.model equipment_model,b.code brigade_code FROM work_orders w JOIN equipment e ON e.id=w.equipment_id LEFT JOIN brigades b ON b.id=w.brigade_id WHERE " + wf + " ORDER BY w.id", wf.Args.ToArray());
        var sf = new Filter();
        sf.Add("e.id=ANY(?)", (object)ids);
        if (c.User.Str("role") == "brigade_member")
            sf.Add("sc.brigade_id=?", c.User["brigade_id"]);
        var schedule = await Bounded(c.Db, "SELECT sc.*,e.workshop_id,e.name equipment_name,e.inventory_number equipment_inventory_number,mt.period_days,mt.name maintenance_type_name,mt.code maintenance_type_code,br.code brigade_code FROM schedules sc JOIN equipment e ON e.id=sc.equipment_id JOIN maintenance_types mt ON mt.id=sc.maintenance_type_id LEFT JOIN brigades br ON br.id=sc.brigade_id WHERE " + sf + " ORDER BY sc.planned_date,sc.id", sf.Args.ToArray());
        return new(eq, orders, schedule);
    }
    public static bool Inside(DateTime? t, DateTime a, DateTime b) => t >= a && t < b;
    public static double Pct(double a, double b) => b == 0 ? 0 : Math.Round(a / b * 100, 2);
    public static double Avg(IEnumerable<double> values)
    {
        var list = values.ToArray();
        return list.Length == 0 ? 0 : list.Average();
    }
    public static double Days(Row w) => Math.Max(0, ((w.Time("actual_end") ?? Json.Now) - (w.Time("actual_start") ?? w.Time("created_at")!.Value)).TotalDays);
    public static double Hours(Row w, DateTime a, DateTime b) => w.Time("actual_start") is { } s ? Math.Max(0, (Min(w.Time("actual_end") ?? Json.Now, b) - Max(s, a)).TotalHours) : 0;
    public static DateTime Max(DateTime a, DateTime b) => a > b ? a : b;
    public static DateTime Min(DateTime a, DateTime b) => a < b ? a : b;
    public static double Merged(IEnumerable<(DateTime start, DateTime end)> input)
    {
        double result = 0;
        DateTime? left = null, right = null;
        foreach (var (a, b) in input.OrderBy(x => x.start))
        {
            if (b <= a)
                continue;
            if (left is null)
            {
                left = a;
                right = b;
            }
            else if (a <= right)
                right = Max(right!.Value, b);
            else
            {
                result += (right!.Value - left.Value).TotalHours;
                left = a;
                right = b;
            }
        }
        if (left is not null)
            result += (right!.Value - left.Value).TotalHours;
        return result;
    }
    public static List<object> Violations(DataSet d)
    {
        var result = new List<(string id, string kind, string severity, string text, string link)>();
        foreach (var w in d.Orders.Where(x => Active.Contains(x.Str("status"))))
        {
            if (w.Time("planned_end") < Json.Now)
                result.Add(("order-" + w.Str("id"), "overdue_request", "critical", "Просрочена заявка " + w.Str("number"), "/work-orders/" + w.Str("id")));
            else if (w.Time("planned_end") < Json.Now.AddDays(1))
                result.Add(("due-" + w.Str("id"), "expiring_request", "warning", "Истекает срок заявки " + w.Str("number"), "/work-orders/" + w.Str("id")));
        }
        foreach (var s in d.Schedules.Where(s => s.Str("status") is not ("completed" or "cancelled") && s.Day("planned_date") < Json.Today))
            result.Add(("schedule-" + s.Str("id"), "overdue_maintenance", "critical", "Просрочено ТО " + s.Str("equipment_id"), "/maintenance-schedule"));
        foreach (var group in d.Schedules.Where(s => s.Num("period_days") > 0).GroupBy(s => (eq: s.Str("equipment_id"), mt: s.Str("maintenance_type_id"))))
        {
            var e = d.Equipment.First(x => x.Str("id") == group.Key.eq);
            if (e.Str("status") == "decommissioned")
                continue;
            var done = d.Orders.Where(w => w.Str("equipment_id") == group.Key.eq && w.Str("maintenance_type_id") == group.Key.mt && w.Time("actual_end") is not null).Select(w => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(w.Time("actual_end")!.Value, Json.Moscow))).ToArray();
            var last = done.Length > 0 ? done.Max() : e.Day("commissioned_on");
            if (last.AddDays((int)group.First().Num("period_days")) < Json.Today)
                result.Add(("interval-" + group.Key.eq + "-" + group.Key.mt, "interval_exceeded", "warning", "Превышен интервал " + group.Key.mt + " для " + e.Str("inventory_number"), "/equipment/" + group.Key.eq));
        }
        return result.OrderBy(x => x.severity != "critical").ThenBy(x => x.id).Select(x => (object)new { x.id, x.kind, x.severity, x.text, x.link }).ToList();
    }
    public static void Map(Api api, RouteGroupBuilder g)
    {
        api.Map(g, "GET", "/dashboard", Dashboard);
        api.Map(g, "GET", "/analytics/dashboard", Dashboard);
        api.Map(g, "GET", "/dashboard/violations", async c => Violations(await Load(c)));
        api.Map(g, "GET", "/analytics/requests-by-status", async c =>
        {
            var (a, b) = Period(c);
            var rows = (await Load(c)).Orders.Where(w => Inside(w.Time("created_at"), a, b)).ToArray();
            return new[] { "created", "assigned", "in_progress", "awaiting_parts", "completed", "closed", "canceled" }.Select(s => { var selected = rows.Where(w => Wire.State(w.Str("status")) == s).ToArray(); return new { status = s, count = selected.Length, pct = Pct(selected.Length, rows.Length), avgDays = Math.Round(Avg(selected.Select(Days)), 3) }; });
        });
        api.Map(g, "GET", "/analytics/requests-slices", async c =>
        {
            var group = c.Q("group") ?? "type";
            if (group is not ("type" or "priority"))
                throw new ApiError(400, "group: type или priority");
            var (a, b) = Period(c);
            var rows = (await Load(c)).Orders.Where(w => Inside(w.Time("created_at"), a, b)).ToArray();
            return (group == "type" ? new[] { "planned", "emergency", "current" } : new[] { "low", "medium", "high", "critical" }).Select(k => new { label = k, value = rows.Count(x => x.Str(group) == k) });
        });
        api.Map(g, "GET", "/analytics/downtime", Downtime);
        api.Map(g, "GET", "/analytics/downtime/{equipment_id}", async c => { var id = c.Http.Request.RouteValues["equipment_id"]!.ToString()!; await Domain.Equipment(c, id); var (a, b) = Period(c, "year"); return (await Load(c)).Orders.Where(x => x.Str("equipment_id") == id && Hours(x, a, b) > 0).OrderByDescending(w => w.Time("actual_start")).Select(x => new { workOrderNumber = x.Str("number"), date = x.Time("actual_start"), hours = Math.Round(Hours(x, a, b), 3), reason = x.Str("cause", x.Str("type")) }); });
        api.Map(g, "GET", "/analytics/materials", Materials);
        api.Map(g, "GET", "/analytics/schedule-completion", ScheduleCompletion);
        api.Map(g, "GET", "/analytics/brigades", Brigades);
    }
    public static async Task<object?> Dashboard(Call c)
    {
        var d = await Load(c);
        var current = Json.Now;
        var today = Json.Today;
        var start = Boundary(new DateOnly(today.Year, today.Month, 1).ToString("yyyy-MM-dd"));
        var prevStart = Boundary(new DateOnly(today.Year, today.Month, 1).AddMonths(-1).ToString("yyyy-MM-dd"));
        var done = d.Orders.Where(w => Inside(w.Time("actual_end"), start, current)).ToArray();
        var prev = d.Orders.Where(w => Inside(w.Time("actual_end"), prevStart, start)).ToArray();
        var created = d.Orders.Where(w => Inside(w.Time("created_at"), start, current)).ToArray();
        Dictionary<string, double> GroupHours(DateTime a, DateTime b) => d.Orders.Where(w => w.Time("actual_start") is not null).GroupBy(w => w.Str("equipment_id")).ToDictionary(x => x.Key, x => Merged(x.Select(w => (Max(w.Time("actual_start")!.Value, a), Min(w.Time("actual_end") ?? current, b)))));
        var hours = GroupHours(start, current);
        var total = hours.Values.Sum();
        var previous = GroupHours(prevStart, start).Values.Sum();
        var plan = d.Schedules.Where(s => s.Str("status") != "cancelled" && s.Day("planned_date").Year == today.Year && s.Day("planned_date").Month == today.Month).ToArray();
        var due = d.Schedules.Where(s => s.Str("status") != "cancelled" && s.Day("planned_date") <= today).ToArray();
        var kpis = new
        {
            equipmentTotal = d.Equipment.Count,
            equipmentInRepair = d.Equipment.Count(x => x.Str("status") == "in_repair"),
            activeWorkOrders = d.Orders.Count(x => Active.Contains(x.Str("status"))),
            ordersToday = d.Orders.Count(x => Active.Contains(x.Str("status")) && Day(x, "planned_start") == today),
            overdueWorkOrders = d.Orders.Count(x => Active.Contains(x.Str("status")) && x.Time("planned_end") < current),
            completedThisMonth = done.Length,
            completionRatePct = Math.Min(100, Pct(done.Length, created.Length)),
            downtimeHoursMonth = Math.Round(total, 3),
            downtimeTrendPct = previous == 0 ? 0 : Math.Round((total - previous) / previous * 100, 2),
            avgCompletionDays = Math.Round(Avg(done.Select(Days)), 3),
            avgCompletionTrendDays = Math.Round(Avg(done.Select(Days)) - Avg(prev.Select(Days)), 3),
            scheduleCompletionPct = Pct(due.Count(x => x.Str("status") == "completed"), due.Length),
            scheduleMonthPlan = plan.Length
        };
        DateOnly Day(Row row, string field) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(row.Time(field)!.Value, Json.Moscow));
        return new
        {
            kpis,
            equipmentStatus = new[] { "active", "repair", "idle", "decommissioned" }.Select(s => new { status = s, count = d.Equipment.Count(e => Wire.State(e.Str("status")) == s) }),
            requestsByWorkshop = d.Equipment.Select(e => e.Str("workshop_id")).Distinct().Order().Select(ws => new { workshopId = ws, created = created.Count(x => x.Str("workshop_id") == ws), completed = done.Count(x => x.Str("workshop_id") == ws) }),
            dynamics30d = Enumerable.Range(0, 30).Select(i => today.AddDays(i - 29)).Select(day => new { date = day, created = d.Orders.Count(x => Day(x, "created_at") == day), completed = d.Orders.Count(x => x.Time("actual_end") is not null && Day(x, "actual_end") == day) }),
            downtimeTop = hours.Where(x => x.Value > 0).OrderByDescending(x => x.Value).Take(5).Select(x => new { equipmentId = x.Key, label = d.Equipment.First(e => e.Str("id") == x.Key).Str("name"), hours = Math.Round(x.Value, 3) }),
            violations = Violations(d),
            recentWorkOrders = d.Orders.Where(x => Active.Contains(x.Str("status")))
                .OrderByDescending(x => x.Time("created_at")).Take(10).Select(x => Wire.Of(x, "order"))
        };
    }
    public static async Task<object?> Downtime(Call c)
    {
        var (a, b) = Period(c);
        var d = await Load(c);
        var spans = d.Orders.Where(w => Hours(w, a, b) > 0).GroupBy(w => w.Str("equipment_id")).ToDictionary(x => x.Key, x => x.ToList());
        double Sum(IEnumerable<Row> rows, DateTime left, DateTime right) => Merged(rows.Select(w => (Max(w.Time("actual_start")!.Value, left), Min(w.Time("actual_end") ?? Json.Now, right))));
        var hours = spans.ToDictionary(x => x.Key, x => Sum(x.Value, a, b));
        var total = hours.Values.Sum();
        var dynamics = new List<object>();
        var date = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(a, Json.Moscow));
        while (Boundary(date.ToString("yyyy-MM-dd")) < b)
        {
            var left = Max(a, Boundary(date.ToString("yyyy-MM-dd")));
            var right = Min(b, Boundary(date.AddDays(1).ToString("yyyy-MM-dd")));
            dynamics.Add(new
            {
                date,
                hours = Math.Round(spans.Values.Sum(x => Sum(x, left, right)), 3)
            });
            date = date.AddDays(1);
        }
        return new
        {
            dynamics,
            top = hours.OrderByDescending(x => x.Value).Take(10).Select(x => new { equipmentId = x.Key, workshopId = d.Equipment.First(e => e.Str("id") == x.Key).Str("workshop_id"), hours = Math.Round(x.Value, 3), pct = Pct(x.Value, total), reason = spans[x.Key].OrderByDescending(w => w.Time("actual_start")).First().Str("cause", spans[x.Key][0].Str("type")) })
        };
    }
    public static async Task<object?> Materials(Call c)
    {
        var (a, b) = Period(c, "year");
        var ids = (await Load(c)).Orders.Select(w => w.Str("id")).ToArray();
        var f = new Filter();
        f.Add("u.work_order_id=ANY(?) AND u.created_at>=? AND u.created_at<?", ids, a, b);
        if (c.Q("materialId") is string material)
            f.Add("m.id=?", material);
        var rows = await c.Db.Query("SELECT m.id,m.name,m.unit,sum(u.quantity) quantity,sum(u.quantity*u.unit_price) cost,array_agg(DISTINCT w.number ORDER BY w.number) numbers FROM material_usages u JOIN materials m ON m.id=u.material_id JOIN work_orders w ON w.id=u.work_order_id WHERE " + f + " GROUP BY m.id ORDER BY cost DESC,m.id", f.Args.ToArray());
        var total = rows.Sum(x => x.Num("cost"));
        return rows.Select(x => new { materialId = x.Str("id"), name = x.Str("name"), unit = x.Str("unit"), quantity = x.Num("quantity"), cost = x.Num("cost"), budgetPct = Pct((double)x.Num("cost"), (double)total), workOrderNumbers = x["numbers"] });
    }
    public static async Task<object?> ScheduleCompletion(Call c)
    {
        var (a, b) = Period(c, "year");
        var d = await Load(c);
        var from = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(a, Json.Moscow));
        var to = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(b, Json.Moscow));
        var rows = d.Schedules.Where(x => x.Day("planned_date") >= from && x.Day("planned_date") < to && x.Str("status") != "cancelled").ToArray();
        object Summary(IEnumerable<Row> items, string key, string val, string publicName)
        {
            var group = items.Where(x => x.Str(key) == val).ToArray();
            var done = group.Count(x => x.Str("status") == "completed");
            return new Dictionary<string, object?> { [publicName] = val, ["planned"] = group.Length, ["done"] = done, ["pct"] = Pct(done, group.Length), ["overdue"] = group.Count(x => x.Str("status") != "completed" && x.Day("planned_date") < Json.Today) };
        }
        var types = await c.Db.Query("SELECT id FROM maintenance_types ORDER BY code");
        return new
        {
            rows = types.Select(t => Summary(rows, "maintenance_type_id", t.Str("id"), "maintenanceTypeId")),
            byWorkshop = d.Schedules.Select(x => x.Str("workshop_id")).Distinct().Order().Select(ws => Summary(rows, "workshop_id", ws, "workshopId")),
            calendar = rows.Select(x => Wire.Of(x, "schedule"))
        };
    }
    public static async Task<object?> Brigades(Call c)
    {
        var (a, b) = Period(c, "year");
        var d = await Load(c);
        var ws = d.Equipment.Select(x => x.Str("workshop_id")).Distinct().ToArray();
        var rows = await c.Db.Query("SELECT * FROM brigades WHERE active AND(workshop_id=ANY($1) OR workshop_id IS NULL) ORDER BY id", (object)ws);
        if (c.User.Str("role") == "brigade_member")
            rows = rows.Where(x => x.Str("id") == c.User.Str("brigade_id")).ToList();
        return rows.Select(br =>
        {
            var selected = d.Orders.Where(x => x.Str("brigade_id") == br.Str("id")).ToArray();
            var done = selected.Where(x => Inside(x.Time("actual_end"), a, b)).ToArray();
            var active = selected.Where(x => Active.Contains(x.Str("status"))).ToArray();
            var avg = Avg(done.Select(Days));
            var overdue = active.Count(x => x.Time("planned_end") < Json.Now);
            return new
            {
                brigadeId = br.Str("id"),
                workshopId = br["workshop_id"],
                completed = done.Length,
                avgDays = Math.Round(avg, 3),
                loadPct = Math.Min(100, active.Length * 20),
                overdue,
                rating = Math.Round(Math.Clamp(5 - overdue * 0.5 - Math.Max(0, avg - 2) * 0.2, 0, 5), 1)
            };
        });
    }
}
