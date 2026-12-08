namespace Toir.Prof.Desktop.Models;

public readonly record struct DowntimeInterval(DateTimeOffset Start, DateTimeOffset? End);

public readonly record struct MaterialCostLine(decimal Quantity, decimal Price);

/// <summary>
/// Чистые функции предметной области, не зависящие от API и UI.
/// Используются экранами и покрыты unit-тестами (TST-01).
/// </summary>
public static class DomainRules
{
    /// <summary>
    /// Суммарный простой за период: интервалы объединяются, пересечения не удваиваются,
    /// открытые интервалы (End = null) обрезаются концом периода.
    /// </summary>
    public static double CalculateDowntimeHours(
        IEnumerable<DowntimeInterval> intervals,
        DateTimeOffset periodStart,
        DateTimeOffset periodEnd)
    {
        if (periodEnd <= periodStart)
            return 0;

        var ranges = intervals
            .Select(x => (Start: x.Start, End: x.End ?? periodEnd))
            .Where(x => x.End > x.Start)
            .Select(x => (Start: x.Start < periodStart ? periodStart : x.Start,
                          End: x.End > periodEnd ? periodEnd : x.End))
            .Where(x => x.End > x.Start)
            .OrderBy(x => x.Start)
            .ToList();

        if (ranges.Count == 0)
            return 0;

        var totalTicks = 0L;
        var currentStart = ranges[0].Start;
        var currentEnd = ranges[0].End;
        foreach (var range in ranges.Skip(1))
        {
            if (range.Start <= currentEnd)
            {
                if (range.End > currentEnd)
                    currentEnd = range.End;
                continue;
            }
            totalTicks += (currentEnd - currentStart).Ticks;
            currentStart = range.Start;
            currentEnd = range.End;
        }
        totalTicks += (currentEnd - currentStart).Ticks;

        return Math.Round(TimeSpan.FromTicks(totalTicks).TotalHours, 3);
    }

    /// <summary>Проверка заявки до отправки на сервер. Возвращает список понятных ошибок.</summary>
    public static IReadOnlyList<string> ValidateWorkOrder(WorkOrderInput input, DateTimeOffset? now = null)
    {
        var errors = new List<string>();
        if (string.IsNullOrWhiteSpace(input.EquipmentId))
            errors.Add("Выберите оборудование");

        if (string.IsNullOrWhiteSpace(input.Type) || input.Type is not ("planned" or "current" or "emergency"))
            errors.Add("Укажите тип заявки");
        if (string.IsNullOrWhiteSpace(input.Priority) || input.Priority is not ("low" or "medium" or "high" or "critical"))
            errors.Add("Укажите приоритет");

        var description = input.Description?.Trim() ?? "";
        if (description.Length == 0)
            errors.Add("Введите описание работ");
        else if (description.Length > 500)
            errors.Add("Описание не должно превышать 500 символов");

        if (input.Type == "emergency" && string.IsNullOrWhiteSpace(input.Reason))
            errors.Add("Для аварийной заявки укажите причину");

        if (input.PlannedStart is not null && input.PlannedEnd is not null && input.PlannedEnd <= input.PlannedStart)
            errors.Add("Плановое окончание должно быть позже начала");

        if (input.PlannedStart is { } start && now is { } moment && start < moment.AddMinutes(-1))
            errors.Add("Плановое начало не может быть в прошлом");

        return errors;
    }

    /// <summary>Стоимость материалов: сумма quantidade × цена, округление до копеек.</summary>
    public static decimal CalculateTotalMaterialCost(IEnumerable<MaterialCostLine> lines)
    {
        decimal total = 0;
        foreach (var line in lines)
        {
            if (line.Quantity < 0 || line.Price < 0)
                throw new ArgumentOutOfRangeException(nameof(lines), "Количество и цена не могут быть отрицательными");
            total += line.Quantity * line.Price;
        }
        return Math.Round(total, 2, MidpointRounding.AwayFromZero);
    }
}
