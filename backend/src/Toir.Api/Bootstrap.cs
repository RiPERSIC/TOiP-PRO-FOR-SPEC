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
        await tx.CommitAsync();
    }

    private static async Task Apply(Db db, NpgsqlConnection conn, NpgsqlTransaction tx, AppSettings settings, string version, string[] names)
    {
        var text = string.Join('\n', names.Select(n => File.ReadAllText(Path.Combine(settings.Root, "sql", n)).Replace("\r\n", "\n")));
        var checksum = Json.Hash(text);
        var old = await db.One("SELECT checksum FROM schema_migrations WHERE version=$1", version);
        if (old is not null)
        {
            if (old.Str("checksum") != checksum)
                throw new InvalidOperationException($"Migration {version} differs from this database. Use a new database or an explicit upgrade migration; do not delete existing data.");
            return;
        }
        await using (var cmd = new NpgsqlCommand(text, conn, tx))
            await cmd.ExecuteNonQueryAsync();
        await db.Query("INSERT INTO schema_migrations(version,checksum) VALUES($1,$2)", version, checksum);
    }
    public static readonly (string id, string email, string name, string role, string? ws, string? brigade)[] Users = [
        ("US-1","admin","Администратор системы","admin",null,null),("US-2","egorov","Егоров А.А.","manager",null,null),("US-3","gromov","Громов В.В.","manager",null,null),
        ("US-4","belov","Белов И.А.","engineer",null,null),("US-5","zaytsev","Зайцев П.Н.","engineer",null,null),("US-6","ivanov","Иванов И.И.","master","WS-1",null),
        ("US-7","petrov","Петров П.П.","master","WS-2",null),("US-8","sidorov","Сидоров С.С.","master","WS-3",null),
        ("US-9","kuznetsov","Кузнецов А.Н.","brigade_member",null,"BR-1"),("US-10","volkov","Волков В.Н.","brigade_member",null,"BR-1"),
        ("US-11","morozov","Морозов П.А.","brigade_member",null,"BR-2"),("US-12","lebedev","Лебедев Н.В.","brigade_member",null,"BR-3")];
    public static async Task Seed(AppSettings settings, NpgsqlDataSource source)
    {
        await using var conn = await source.OpenConnectionAsync();
        await using var tx = await conn.BeginTransactionAsync();
        var db = new Db(conn, tx);
        await db.Query("SELECT pg_advisory_xact_lock(82734192)");
        await using (var cmd = new NpgsqlCommand(await File.ReadAllTextAsync(Path.Combine(settings.Root, "sql", "seed.sql")), conn, tx))
            await cmd.ExecuteNonQueryAsync();
        var hash = await Security.HashPassword("toir2027");
        foreach (var (id, email, name, role, ws, brigade) in Users)
        if (await db.One("SELECT id FROM users WHERE id=$1", id) is null)
            await db.Insert("users", new Row { ["id"] = id, ["email"] = email + "@toir-prof.ru", ["full_name"] = name, ["password_hash"] = hash, ["role"] = role, ["workshop_id"] = ws, ["brigade_id"] = brigade, ["position"] = role switch { "admin" => "Администратор", "manager" => "Руководитель ТОиР", "engineer" => "Инженер по ТОиР", "master" => "Мастер цеха", _ => "Ремонтник" } });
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
