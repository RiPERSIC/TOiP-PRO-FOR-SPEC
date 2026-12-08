using Toir.Prof.Desktop.Models;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class DomainRulesTests
{
    private static readonly DateTimeOffset PeriodStart =
        new(2026, 12, 7, 8, 0, 0, TimeSpan.Zero);

    [Fact]
    public void CalculateDowntimeHours_MergesOverlapsAndClipsToPeriod()
    {
        var intervals = new[]
        {
            new DowntimeInterval(PeriodStart.AddHours(1), PeriodStart.AddHours(4)),
            new DowntimeInterval(PeriodStart.AddHours(3), PeriodStart.AddHours(6)),
            new DowntimeInterval(PeriodStart.AddHours(8), PeriodStart.AddHours(12))
        };

        var hours = DomainRules.CalculateDowntimeHours(intervals, PeriodStart, PeriodStart.AddHours(10));

        Assert.Equal(7, hours);
    }

    [Fact]
    public void CalculateDowntimeHours_ClipsOpenIntervalToPeriodEnd()
    {
        var intervals = new[] { new DowntimeInterval(PeriodStart.AddHours(2), null) };

        var hours = DomainRules.CalculateDowntimeHours(intervals, PeriodStart, PeriodStart.AddHours(10));

        Assert.Equal(8, hours);
    }

    [Fact]
    public void CalculateDowntimeHours_InvalidPeriod_ReturnsZero()
    {
        var intervals = new[] { new DowntimeInterval(PeriodStart, PeriodStart.AddHours(1)) };

        Assert.Equal(0, DomainRules.CalculateDowntimeHours(intervals, PeriodStart, PeriodStart));
        Assert.Equal(0, DomainRules.CalculateDowntimeHours(intervals, PeriodStart, PeriodStart.AddHours(-1)));
        Assert.Equal(0, DomainRules.CalculateDowntimeHours([], PeriodStart, PeriodStart.AddHours(1)));
    }

    [Fact]
    public void ValidateWorkOrder_EmptyInput_ReportsRequiredFields()
    {
        var errors = DomainRules.ValidateWorkOrder(new WorkOrderInput());

        Assert.Contains("Выберите оборудование", errors);
        Assert.Contains("Укажите тип заявки", errors);
        Assert.Contains("Укажите приоритет", errors);
        Assert.Contains("Введите описание работ", errors);
        Assert.Equal(4, errors.Count);
    }

    [Fact]
    public void ValidateWorkOrder_EmergencyRequiresReason()
    {
        var input = new WorkOrderInput
        {
            EquipmentId = "EQ-001",
            Type = "emergency",
            Priority = "high",
            Description = "Течь масла"
        };

        var errors = DomainRules.ValidateWorkOrder(input);

        Assert.Contains("Для аварийной заявки укажите причину", errors);
    }

    [Fact]
    public void ValidateWorkOrder_ValidInput_HasNoErrors()
    {
        var input = new WorkOrderInput
        {
            EquipmentId = "EQ-001",
            Type = "planned",
            Priority = "medium",
            Description = "Плановое ТО"
        };

        Assert.Empty(DomainRules.ValidateWorkOrder(input));
    }

    [Fact]
    public void ValidateWorkOrder_RejectsPastStartAndInvertedPeriod()
    {
        var now = new DateTimeOffset(2026, 12, 7, 10, 0, 0, TimeSpan.Zero);
        var input = new WorkOrderInput
        {
            EquipmentId = "EQ-001",
            Type = "planned",
            Priority = "medium",
            Description = "Работы",
            PlannedStart = now.AddHours(2),
            PlannedEnd = now.AddHours(1)
        };

        var errors = DomainRules.ValidateWorkOrder(input, now);

        Assert.Contains("Плановое окончание должно быть позже начала", errors);

        input = input with { PlannedStart = now.AddHours(-2), PlannedEnd = now.AddHours(2) };
        errors = DomainRules.ValidateWorkOrder(input, now);
        Assert.Contains("Плановое начало не может быть в прошлом", errors);
    }

    [Fact]
    public void CalculateTotalMaterialCost_RoundsToKopecks()
    {
        var total = DomainRules.CalculateTotalMaterialCost(
        [
            new MaterialCostLine(1.5m, 2.333m),
            new MaterialCostLine(2, 10)
        ]);

        Assert.Equal(23.50m, total);
        Assert.Equal(0m, DomainRules.CalculateTotalMaterialCost([]));
    }

    [Fact]
    public void CalculateTotalMaterialCost_NegativeQuantity_Throws()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() =>
            DomainRules.CalculateTotalMaterialCost([new MaterialCostLine(-1, 10)]));
    }
}
