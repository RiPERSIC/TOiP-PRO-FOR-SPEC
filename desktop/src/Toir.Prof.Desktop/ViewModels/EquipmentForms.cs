using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

internal static class EquipmentForms
{
    public static List<FormField> Build(IReadOnlyList<Workshop> workshops, Equipment? existing = null)
    {
        var workshopOptions = workshops.Select(x => new ChoiceOption(x.Id, x.Display)).ToList();
        if (workshopOptions.Count == 0)
            workshopOptions.Add(new ChoiceOption("", "— нет цехов —"));
        var selectedWorkshop = workshopOptions.FirstOrDefault(x => x.Value == existing?.WorkshopId) ?? workshopOptions[0];
        var statusOptions = new List<ChoiceOption>
        {
            new("active", "В работе"),
            new("repair", "В ремонте"),
            new("idle", "В простое"),
            new("decommissioned", "Списано")
        };
        var selectedStatus = statusOptions.FirstOrDefault(x => x.Value == existing?.Status) ?? statusOptions[0];

        return
        [
            new() { Key = "name", Label = "Наименование", Required = true, Value = existing?.Name, Placeholder = "Например: Токарный станок" },
            new() { Key = "model", Label = "Модель", Required = true, Value = existing?.Model, Placeholder = "16К20" },
            new()
            {
                Key = "inventoryNumber", Label = "Инвентарный номер", Value = existing?.InventoryNumber,
                IsReadOnly = existing is not null,
                Help = existing is not null ? "Инвентарный номер нельзя изменить" : "Пусто — будет создан автоматически"
            },
            new() { Key = "factoryNumber", Label = "Заводской номер", Value = existing?.FactoryNumber },
            new() { Key = "workshopId", Label = "Цех", Kind = FieldKind.Choice, Required = true, Options = workshopOptions, SelectedOption = selectedWorkshop },
            new()
            {
                Key = "commissioningDate", Label = "Дата ввода в эксплуатацию", Kind = FieldKind.Date, Required = existing is null,
                Value = FormValues.FormatDate(existing?.CommissioningDate), Placeholder = "ДД.ММ.ГГГГ"
            },
            new()
            {
                Key = "startDate", Label = "Дата начала работы", Kind = FieldKind.Date,
                Value = FormValues.FormatDate(existing?.StartDate), Placeholder = "ДД.ММ.ГГГГ"
            },
            new() { Key = "status", Label = "Статус", Kind = FieldKind.Choice, Options = statusOptions, SelectedOption = selectedStatus },
            new() { Key = "manufacturer", Label = "Производитель", Value = existing?.Manufacturer },
            new() { Key = "location", Label = "Расположение", Value = existing?.Location },
            new()
            {
                Key = "warrantyUntil", Label = "Гарантия до", Kind = FieldKind.Date,
                Value = FormValues.FormatDate(existing?.WarrantyUntil), Placeholder = "ДД.ММ.ГГГГ"
            },
            new() { Key = "passportUrl", Label = "Ссылка на паспорт", Value = existing?.PassportUrl }
        ];
    }

    public static EquipmentInput ToInput(IReadOnlyDictionary<string, string?> values)
    {
        return new EquipmentInput
        {
            Name = FormValues.Required(values, "name", "Наименование"),
            Model = FormValues.Required(values, "model", "Модель"),
            InventoryNumber = FormValues.Text(values, "inventoryNumber"),
            FactoryNumber = FormValues.Text(values, "factoryNumber"),
            WorkshopId = FormValues.Required(values, "workshopId", "Цех"),
            CommissioningDate = FormValues.OptionalDate(values, "commissioningDate", "Дата ввода в эксплуатацию"),
            StartDate = FormValues.OptionalDate(values, "startDate", "Дата начала работы"),
            Status = FormValues.Text(values, "status"),
            Manufacturer = FormValues.Text(values, "manufacturer"),
            Location = FormValues.Text(values, "location"),
            WarrantyUntil = FormValues.OptionalDate(values, "warrantyUntil", "Гарантия до"),
            PassportUrl = FormValues.Text(values, "passportUrl")
        };
    }
}
