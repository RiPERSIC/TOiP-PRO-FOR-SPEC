using Toir.Prof.Desktop.Models;

namespace Toir.Prof.Desktop.Tests;

public static class TestData
{
    public static readonly DateTimeOffset Now = new(2026, 12, 7, 10, 0, 0, TimeSpan.FromHours(3));

    public static User User(string role = "admin", string id = "US-1") => new(
        id,
        $"{role}@toir-prof.ru",
        null,
        "Иванов Иван Иванович",
        "Мастер цеха",
        role,
        "WS-1",
        role == "brigade_member" ? "BR-1" : null,
        true,
        Now.AddDays(-30));

    public static Equipment Equipment() => new(
        "EQ-001",
        "INV-001",
        "Токарный станок",
        "16К20",
        "F-100",
        "WS-1",
        "active",
        new DateOnly(2020, 1, 15),
        new DateOnly(2020, 2, 1),
        null,
        "Станкозавод",
        new DateOnly(2027, 1, 15),
        "https://example.test/passport.pdf",
        "Участок №1",
        Now.AddYears(-2),
        Now);

    public static Workshop Workshop() => new("WS-1", "Цех №1", "Механосборочный цех", "WS-1");

    public static Brigade Brigade() => new(
        "BR-1",
        "Бригада №1",
        "Механики-ремонтники",
        "Механики",
        "WS-1",
        "Цех №1",
        "US-2",
        true,
        [User("brigade_member", "US-2")],
        ["US-2"],
        1,
        40);

    public static MaintenanceType MaintenanceType() => new(
        "TO-1",
        "TO-1",
        "Ежемесячное ТО",
        "Плановое обслуживание",
        30,
        2,
        true,
        true);

    public static Material Material() => new(
        "M-001",
        "MAT-001",
        "Подшипник",
        "шт",
        10,
        2,
        1200,
        "Склад №1",
        "ООО Поставка",
        true);

    public static MaterialDetail MaterialDetail() => new(Material(), [MaterialUsage()]);

    public static MaterialUsage MaterialUsage() => new(
        "MU-1",
        "WO-1",
        "M-001",
        "Подшипник",
        "шт",
        2,
        1200,
        "Замена",
        "US-1",
        Now.AddHours(-2));

    public static WorkOrder Order(string status = "assigned") => new(
        "WO-1",
        "Z-2026-000001",
        "EQ-001",
        "Токарный станок",
        "16К20",
        "TO-1",
        null,
        "US-1",
        "Иванов Иван Иванович",
        "BR-1",
        "Бригада №1",
        "planned",
        "high",
        "Заменить подшипник",
        "Износ",
        status,
        Now,
        Now.AddHours(8),
        status is "in_progress" or "awaiting_parts" or "completed" or "closed" ? Now.AddHours(1) : null,
        status is "completed" or "closed" ? Now.AddHours(5) : null,
        status is "completed" or "closed" ? "Работы выполнены" : null,
        status == "canceled" ? "Отмена" : null,
        Now.AddDays(-1),
        Now,
        2.5,
        false);

    public static WorkOrderDetail Detail(string status = "assigned") => new(
        Order(status),
        [new WorkOrderTimeline("TL-1", "WO-1", status, "US-1", Now)],
        [MaterialUsage()],
        Equipment(),
        Brigade(),
        User());

    public static ScheduleEntry Schedule() => new(
        "SCH-1",
        "EQ-001",
        "TO-1",
        new DateOnly(2026, 12, 20),
        "BR-1",
        "planned",
        null,
        "Плановое ТО",
        Now,
        "Токарный станок",
        "16К20",
        "INV-001",
        "WS-1",
        "Ежемесячное ТО",
        "Бригада №1");

    public static Notification Notification() => new(
        "NT-1",
        "work_order",
        "ТОиР-Проф",
        "Назначена заявка Z-2026-000001",
        "/work-orders/WO-1",
        false,
        Now,
        "info");

    public static AuditEntry Audit() => new(
        1,
        "US-1",
        "work_orders",
        "WO-1",
        "UPDATE",
        null,
        null,
        "127.0.0.1",
        Now);

    public static Dashboard Dashboard()
    {
        var kpis = new DashboardKpis(15, 2, 5, 1, 10, 80, 12.5, -5, 1.2, -0.3, 75, 8, OrdersToday: 3);
        return new Dashboard(
            kpis,
            [new EquipmentStatusCount("active", 10), new EquipmentStatusCount("repair", 2)],
            [new RequestsByWorkshop("WS-1", 5, 3)],
            [new DynamicsPoint(new DateOnly(2026, 12, 6), 2, 1)],
            [new DowntimeTopItem("EQ-001", "Токарный станок", 4.2)],
            [new Violation("V-1", "overdue_request", "critical", "Просрочена заявка Z-2026-000001", "/work-orders/WO-1")],
            [Order()]);
    }

    public static LoginResult Login() => new("access-token", "refresh-token", 3600, User());

    public static EquipmentDetail EquipmentDetail() => new(
        Equipment(),
        Workshop(),
        [new EquipmentStatusHistory("H-1", "EQ-001", "active", Now)],
        [Order()],
        [Schedule()],
        4.5);

    public static ReportPreview ReportPreview() => new(
        "Отчёт по простоям",
        [
            new ReportColumn("equipment", "Оборудование", "string"),
            new ReportColumn("hours", "Простой, ч", "number")
        ],
        [
            new ReportPreviewRow(new Dictionary<string, string?>
            {
                ["equipment"] = "Токарный станок",
                ["hours"] = "4,2"
            })
        ],
        [new ReportSeriesItem("Токарный станок", 4.2)],
        [new ReportSummaryItem("Всего часов", "4,2")]);

    public static PagedResult<T> Page<T>(IReadOnlyList<T> items) => new(items.ToList(), items.Count, 1, 25);
}
