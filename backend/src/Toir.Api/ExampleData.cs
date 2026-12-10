using Npgsql;

namespace Toir.Api;

// Opt-in only. Never called by --seed, migrations, setup or normal application startup.
public static class ExampleData
{
    public static async Task Add(NpgsqlDataSource source)
    {
        await using var connection = await source.OpenConnectionAsync();
        await using var transaction = await connection.BeginTransactionAsync();
        var db = new Db(connection, transaction);
        await Add(db);
        await transaction.CommitAsync();
    }
    public static async Task<object> Add(Db db)
    {
        await db.Query("SELECT pg_advisory_xact_lock(82734196)");
        if (await db.One("SELECT id FROM example_data_batches WHERE id='fleet-v1'") is not null)
        {
            Console.WriteLine("Example fleet-v1 already exists; nothing added.");
            return new { alreadyExists=true, batch="fleet-v1" };
        }
        var admin = await db.One("SELECT id FROM users WHERE role='admin' AND active ORDER BY id LIMIT 1") ?? throw new InvalidOperationException("Run setup first: an active administrator is required.");
        await db.Query("SELECT set_config('app.actor_id',$1,true)", admin.Str("id"));
        // Dedicated EX-* records; a collision aborts the transaction instead of overwriting user data.
        var hash = await Security.HashPassword("Example2027!");
        var today = Json.Today;
        var names = new[] { "Трактор Беларус", "Трактор Кировец", "Экскаватор", "Вилочный погрузчик", "Дизель-генератор", "Компрессор", "Токарный станок", "Сварочный аппарат", "Автокран", "Бульдозер" };
        var models = new[] { "82.1", "К-744Р", "ЭО-2621", "CPCD30", "АД-100", "ВК-20", "16К20", "ВДУ-506", "КС-45717", "Б10М" };
        for (var w = 1; w <= 3; w++)
        {
            await db.Insert("workshops", new Row { ["id"] = $"EX-WS-{w}", ["code"] = $"ДЕМО-{w}", ["name"] = new[] { "Учебный парк тракторов", "Учебный ремонтный участок", "Учебный транспортный участок" }[w - 1] });
            await db.Insert("brigades", new Row { ["id"] = $"EX-BR-{w}", ["code"] = $"ДЕМО-БР-{w}", ["name"] = $"Учебная ремонтная бригада {w}", ["specialization"] = "Ремонт техники", ["workshop_id"] = $"EX-WS-{w}" });
            for (var u = 0; u < 4; u++)
            {
                var id = $"EX-US-{w}-{u}";
                await db.Insert("users", new Row { ["id"] = id, ["email"] = $"example{w}{u}@example.invalid", ["full_name"] = new[] { "Смирнов Алексей", "Козлов Дмитрий", "Орлова Мария", "Васильев Сергей" }[u] + $" (демо {w})", ["position"] = u == 0 ? "Мастер" : u == 1 ? "Бригадир" : "Механик", ["role"] = u == 0 ? "master" : "brigade_member", ["workshop_id"] = u == 0 ? $"EX-WS-{w}" : null, ["brigade_id"] = u == 0 ? null : $"EX-BR-{w}", ["password_hash"] = hash });
            }
            await db.Query("UPDATE brigades SET leader_id=$1 WHERE id=$2", $"EX-US-{w}-1", $"EX-BR-{w}");
        }
        var materialIds = new Dictionary<int, string>();
        var externalIds = new[] { "demo-oil", "demo-filter", "demo-belt", "demo-bearing" };
        for (var m = 1; m <= 4; m++)
        {
            var unit = m == 1 ? "л" : "шт";
            var imported = await db.One("SELECT m.id,m.unit,l.external_id FROM materials m LEFT JOIN onec_material_links l ON l.material_id=m.id WHERE m.code=$1 FOR UPDATE OF m", $"EX-MAT-{m}");
            if (imported is not null)
            {
                if (imported.Str("external_id") != externalIds[m - 1] || imported.Str("unit") != unit)
                    throw new InvalidOperationException("Example material code already belongs to unrelated data; nothing added.");
                materialIds[m] = imported.Str("id");
                await db.Query("UPDATE materials SET quantity=quantity+200 WHERE id=$1", materialIds[m]);
            }
            else
            {
                materialIds[m] = $"EX-MAT-{m}";
                await db.Insert("materials", new Row { ["id"] = materialIds[m], ["code"] = $"EX-MAT-{m}", ["name"] = new[] { "Масло моторное (демо)", "Фильтр масляный (демо)", "Ремень привода (демо)", "Подшипник (демо)" }[m - 1], ["unit"] = unit, ["quantity"] = 200m, ["min_quantity"] = 20m, ["price"] = m * 350m });
            }
        }
        await db.Insert("maintenance_types", new Row { ["id"] = "EX-TO", ["code"] = "EX-TO", ["name"] = "Техническое обслуживание учебной техники", ["period_days"] = 90, ["period_hours"] = 500m, ["duration_hours"] = 4m });
        for (var i = 0; i < 30; i++)
        {
            var n = i + 1;
            var ws = i % 3 + 1;
            var eq = $"EX-EQ-{n:000}";
            await db.Insert("equipment", new Row { ["id"] = eq, ["inventory_number"] = eq, ["name"] = names[i % names.Length] + " (демо)", ["model"] = models[i % models.Length], ["serial_number"] = $"DEMO-{n:00000}", ["workshop_id"] = $"EX-WS-{ws}", ["commissioned_on"] = today.AddYears(-4).AddDays(i), ["started_on"] = today.AddYears(-4).AddDays(i + 1), ["running_hours"] = 1000m + i * 120, ["created_by"] = admin.Str("id"), ["location"] = $"Учебная площадка {ws}" });
            // Two genuine past work orders per asset, including historical write-offs and immutable prices.
            for (var h = 0; h < 2; h++)
            {
                var start = DateTime.SpecifyKind(today.AddDays(-90 + i - h * 80).ToDateTime(new TimeOnly(8, 0)), DateTimeKind.Utc);
                var order = $"EX-WO-{n:000}-{h}";
                var historicalSchedule = $"EX-HSCH-{n:000}-{h}";
                await db.Insert("schedules", new Row { ["id"] = historicalSchedule, ["equipment_id"] = eq, ["maintenance_type_id"] = "EX-TO", ["planned_date"] = DateOnly.FromDateTime(start), ["brigade_id"] = $"EX-BR-{ws}", ["status"] = "completed", ["note"] = $"Выполнено {start:dd.MM.yyyy}; отчёт в заявке {order} (демо)" });
                await db.Insert("work_orders", new Row { ["id"] = order, ["number"] = order, ["equipment_id"] = eq, ["maintenance_type_id"] = "EX-TO", ["schedule_id"] = historicalSchedule, ["brigade_id"] = $"EX-BR-{ws}", ["created_by"] = admin.Str("id"), ["type"] = h == 0 ? "planned" : "emergency", ["priority"] = "medium", ["description"] = h == 0 ? "Плановое ТО: замена масла и фильтра (учебный пример)" : "Восстановительный ремонт привода (учебный пример)", ["cause"] = "Учебные данные", ["created_at"] = start.AddDays(-1), ["planned_start"] = start, ["planned_end"] = start.AddHours(4) });
                await db.Query("UPDATE work_orders SET status='assigned' WHERE id=$1", order);
                await db.Query("UPDATE work_orders SET status='in_progress',actual_start=$2 WHERE id=$1", order, start);
                await db.Insert("material_usages", new Row { ["id"] = $"EX-USE-{n:000}-{h}", ["work_order_id"] = order, ["material_id"] = materialIds[h == 0 ? 1 : 3], ["quantity"] = h == 0 ? 2m : 1m, ["unit_price"] = 0m, ["created_by"] = admin.Str("id"), ["created_at"] = start.AddHours(1), ["comment"] = "Учебное списание" });
                await db.Query("UPDATE work_orders SET status='completed',actual_end=$2,report='Работы выполнены, проверка исправности пройдена (демо)' WHERE id=$1", order, start.AddHours(3));
                await db.Query("UPDATE work_orders SET status='closed' WHERE id=$1", order);
            }
            foreach (var offset in new[] { i - 10, i + 30 })
                await db.Insert("schedules", new Row { ["id"] = $"EX-SCH-{n:000}-{offset}", ["equipment_id"] = eq, ["maintenance_type_id"] = "EX-TO", ["planned_date"] = today.AddDays(offset) });
            var created = Json.Now;
            await db.Insert("work_orders", new Row { ["id"] = $"EX-OPEN-{n:000}", ["number"] = $"EX-OPEN-{n:000}", ["equipment_id"] = eq, ["created_by"] = admin.Str("id"), ["type"] = i % 2 == 0 ? "planned" : "emergency", ["priority"] = i % 3 == 0 ? "high" : "medium", ["cause"] = "Учебная неисправность", ["description"] = "Диагностика и очередное обслуживание (демо)", ["created_at"] = created, ["planned_start"] = created.AddDays(i + 1), ["planned_end"] = created.AddDays(i + 1).AddHours(4) });
        }
        var summary = new { equipment = 30, employees = 12, workshops = 3, brigades = 3, materials = 4, closedRepairs = 60, openRequests = 30, plannedCalendarEntries = 60, completedCalendarEntries = 60 };
        await db.Insert("example_data_batches", new Row { ["id"] = "fleet-v1", ["summary"] = Json.Object(summary) });
        Console.WriteLine(System.Text.Json.JsonSerializer.Serialize(summary));
        Console.WriteLine("Optional example data added. Example employees: example10@example.invalid / Example2027!");
        return summary;
    }
}
