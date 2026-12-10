using System.Security.Cryptography;
using System.Text;
using Npgsql;

namespace Toir.Api;

public static class Bootstrap
{
    public static async Task Migrate(AppSettings settings, NpgsqlDataSource source)
    {
        await using var conn = await source.OpenConnectionAsync();
        await using var tx = await conn.BeginTransactionAsync();
        var db = new Db(conn, tx);
        await db.Query("SELECT pg_advisory_xact_lock(82734191)");
        await db.Query("CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())");
        await Apply(db, conn, tx, settings, "001", ["schema.sql", "triggers.sql", "functions.sql", "procedures.sql"]);
        await Apply(db, conn, tx, settings, "002", ["002_desktop.sql"]);
        await Apply(db, conn, tx, settings, "003", ["003_maintenance_hours.sql"]);
        await Apply(db, conn, tx, settings, "004", ["004_next_maintenance_hours.sql"]);
        await Apply(db, conn, tx, settings, "005", ["005_onec.sql"]);
        await Apply(db, conn, tx, settings, "006", ["006_onec_bridge.sql"]);
        await Apply(db, conn, tx, settings, "007", ["007_webp_photos.sql"]);
        await tx.CommitAsync();
    }

    // Checksums of already shipped migrations. An existing stand upgrades in place
    // through later additive migrations instead of failing the whole startup.
    private static readonly Dictionary<string, string[]> LegacyChecksums = new()
    {
        ["001"] =
        [
            "836eab3e29bff4faf44a011b4e9b5380f63683c262b7ff388e46b9575ff2f2d8",
            "a24d3441854c36e54ddf1e80ed971d5afd4e495b70173481145c042203588374"
        ]
    };

    private static async Task Apply(Db db, NpgsqlConnection conn, NpgsqlTransaction tx, AppSettings settings, string version, string[] names)
    {
        var text = string.Join('\n', names.Select(n => File.ReadAllText(Path.Combine(settings.Root, "sql", n)).Replace("\r\n", "\n")));
        var checksum = Json.Hash(text);
        var old = await db.One("SELECT checksum FROM schema_migrations WHERE version=$1", version);
        if (old is not null)
        {
            if (old.Str("checksum") == checksum)
                return;
            if (LegacyChecksums.TryGetValue(version, out var legacy) && legacy.Contains(old.Str("checksum")))
            {
                await db.Query("UPDATE schema_migrations SET checksum=$1 WHERE version=$2", checksum, version);
                return;
            }
            throw new InvalidOperationException($"Migration {version} differs from this database. Use a new database or an explicit upgrade migration; do not delete existing data.");
        }
        await using (var cmd = new NpgsqlCommand(text, conn, tx))
            await cmd.ExecuteNonQueryAsync();
        await db.Query("INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)", version, checksum);
    }
    public static readonly (string id, string email, string name, string position, string phone, string role, string? ws, string? brigade)[] Users = [
        ("US-1","admin","Администратор системы","Администратор системы","+7 (900) 000-00-01","admin",null,null),
        ("US-2","egorov","Егоров А.А.","Главный инженер","+7 (900) 000-00-02","manager",null,null),
        ("US-3","gromov","Громов В.В.","Начальник РМС","+7 (900) 000-00-03","manager",null,null),
        ("US-4","belov","Белов И.А.","Инженер по ТОиР","+7 (900) 000-00-04","engineer",null,null),
        ("US-5","zaytsev","Зайцев П.Н.","Инженер по ТОиР","+7 (900) 000-00-05","engineer",null,null),
        ("US-6","ivanov","Иванов И.И.","Мастер цеха","+7 (900) 000-00-06","master","WS-1",null),
        ("US-7","petrov","Петров П.П.","Мастер цеха","+7 (900) 000-00-07","master","WS-2",null),
        ("US-8","sidorov","Сидоров С.С.","Мастер цеха","+7 (900) 000-00-08","master","WS-3",null),
        ("US-9","kuznetsov","Кузнецов А.Н.","Бригадир","+7 (900) 000-00-09","brigade_member",null,"BR-1"),
        ("US-10","volkov","Волков В.Н.","Слесарь-ремонтник","+7 (900) 000-00-10","brigade_member",null,"BR-1"),
        ("US-11","morozov","Морозов П.А.","Бригадир","+7 (900) 000-00-11","brigade_member",null,"BR-2"),
        ("US-12","lebedev","Лебедев Н.В.","Бригадир","+7 (900) 000-00-12","brigade_member",null,"BR-3"),
        ("US-13","sokolov","Соколов Д.М.","Слесарь-ремонтник","+7 (900) 000-00-13","brigade_member",null,"BR-1"),
        ("US-14","popov","Попов Е.А.","Слесарь-ремонтник","+7 (900) 000-00-14","brigade_member",null,"BR-1"),
        ("US-15","novikov","Новиков С.Ю.","Электрогазосварщик","+7 (900) 000-00-15","brigade_member",null,"BR-2"),
        ("US-16","fedorov","Фёдоров К.И.","Электрогазосварщик","+7 (900) 000-00-16","brigade_member",null,"BR-2"),
        ("US-17","mikhailov","Михайлов Р.О.","Сварщик","+7 (900) 000-00-17","brigade_member",null,"BR-2"),
        ("US-18","semenov","Семёнов Т.В.","Слесарь-ремонтник","+7 (900) 000-00-18","brigade_member",null,"BR-2"),
        ("US-19","pavlov","Павлов А.С.","Электромонтёр","+7 (900) 000-00-19","brigade_member",null,"BR-3"),
        ("US-20","krylov","Крылов М.Д.","Электромонтёр","+7 (900) 000-00-20","brigade_member",null,"BR-3"),
        ("US-21","orlov","Орлов И.П.","Электромонтёр","+7 (900) 000-00-21","brigade_member",null,"BR-3")];
    public static async Task Seed(AppSettings settings, NpgsqlDataSource source)
    {
        await using var conn = await source.OpenConnectionAsync();
        await using var tx = await conn.BeginTransactionAsync();
        var db = new Db(conn, tx);
        await db.Query("SELECT pg_advisory_xact_lock(82734192)");
        await using (var cmd = new NpgsqlCommand(await File.ReadAllTextAsync(Path.Combine(settings.Root, "sql", "seed.sql")), conn, tx))
            await cmd.ExecuteNonQueryAsync();
        var hash = await Security.HashPassword("toir2027");
        foreach (var (id, email, name, position, phone, role, ws, brigade) in Users)
            await db.Query(
                """
                INSERT INTO users(id,email,full_name,position,phone,password_hash,role,workshop_id,brigade_id)
                VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
                ON CONFLICT (id) DO UPDATE SET
                    full_name=EXCLUDED.full_name,
                    position=EXCLUDED.position,
                    phone=COALESCE(users.phone,EXCLUDED.phone),
                    role=EXCLUDED.role,
                    workshop_id=EXCLUDED.workshop_id,
                    brigade_id=EXCLUDED.brigade_id
                """,
                id, email + "@toir-prof.ru", name, position, phone, hash, role, ws, brigade);
        foreach (var (brigade, leader) in new[] { ("BR-1", "US-9"), ("BR-2", "US-11"), ("BR-3", "US-12") })
            await db.Query("UPDATE brigades SET leader_id=$1 WHERE id=$2 AND leader_id IS NULL", leader, brigade);
        var i = 0;
        foreach (var (eq, brigade) in new[] { ("EQ-002", "BR-1"), ("EQ-006", "BR-2"), ("EQ-013", "BR-3") })
        {
            var id = "DEMO-CLOSED-" + (++i);
            if (await db.One("SELECT id FROM work_orders WHERE id=$1", id) is not null)
                continue;
            var now = Json.Now;
            await db.Insert("work_orders", new Row
            {
                ["id"] = id,
                ["equipment_id"] = eq,
                ["created_by"] = "US-4",
                ["brigade_id"] = brigade,
                ["type"] = "planned",
                ["priority"] = "medium",
                ["description"] = "Демонстрационная история выполненного обслуживания",
                ["status"] = "closed",
                ["maintenance_type_id"] = "TO-1",
                ["created_at"] = now.AddDays(-6),
                ["planned_start"] = now.AddDays(-5),
                ["planned_end"] = now.AddDays(-5).AddHours(4),
                ["actual_start"] = now.AddDays(-5),
                ["actual_end"] = now.AddDays(-5).AddHours(3),
                ["report"] = "Обслуживание выполнено, оборудование исправно"
            });
        }
        await tx.CommitAsync();
    }
}
