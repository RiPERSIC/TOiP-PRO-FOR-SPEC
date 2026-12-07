namespace Toir.Prof.Desktop.Models;

public static class Labels
{
    public static string Status(string value) => value switch
    {
        "created" => "Создана",
        "assigned" => "Назначена",
        "in_progress" => "В работе",
        "awaiting_parts" => "Ожидает материалов",
        "completed" => "Выполнена · приёмка",
        "closed" => "Закрыта",
        "canceled" => "Отменена",
        "active" => "В работе",
        "repair" => "В ремонте",
        "idle" => "В простое",
        "decommissioned" => "Списано",
        "planned" => "Запланировано",
        "done" => "Выполнено",
        "overdue" => "Просрочено",
        _ => value
    };

    public static string Priority(string value) => value switch
    {
        "low" => "Низкий",
        "medium" => "Средний",
        "high" => "Высокий",
        "critical" => "Критический",
        _ => value
    };

    public static string OrderType(string value) => value switch
    {
        "planned" => "Плановая",
        "emergency" => "Аварийная",
        "current" => "Текущая",
        _ => value
    };

    public static string Role(string value) => value switch
    {
        "admin" => "Администратор",
        "manager" => "Руководитель",
        "engineer" => "Инженер",
        "master" => "Мастер цеха",
        "brigade_member" => "Член бригады",
        _ => value
    };

    public static string ReportType(string value) => value switch
    {
        "requests" => "Заявки",
        "downtime" => "Простои",
        "materials" => "Материалы",
        "schedule" => "График ТО",
        "brigades" => "Бригады",
        "equipment" => "Карточка оборудования",
        "work_order" => "Карточка заявки",
        "workshop" => "Сводный отчёт по цеху",
        _ => value
    };

    public static string Severity(string value) => value switch
    {
        "critical" => "Критично",
        "warning" => "Внимание",
        "info" => "Информация",
        _ => value
    };

    public static string ViolationKind(string value) => value switch
    {
        "overdue_request" => "Просроченная заявка",
        "expiring_request" => "Истекает срок заявки",
        "overdue_maintenance" => "Просроченное ТО",
        "interval_exceeded" => "Превышен интервал ТО",
        _ => value
    };
}
