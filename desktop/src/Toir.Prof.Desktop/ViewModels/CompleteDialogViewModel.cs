using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class CompleteMaterialRow : ObservableObject
{
    public CompleteMaterialRow(IReadOnlyList<ChoiceOption> options)
    {
        Options = options;
        SelectedOption = options.FirstOrDefault();
        Quantity = "1";
    }

    public IReadOnlyList<ChoiceOption> Options { get; }

    [ObservableProperty]
    private ChoiceOption? selectedOption;

    [ObservableProperty]
    private string quantity = "1";
}

public sealed partial class CompleteDialogViewModel : ViewModelBase
{
    public CompleteDialogViewModel(WorkOrderDetail detail, IReadOnlyList<Material> materials)
    {
        OrderNumber = detail.WorkOrder.Number;
        MaterialOptions = materials
            .Where(x => x.IsActive && x.Quantity > 0)
            .Select(x => new ChoiceOption(x.Id, $"{x.Name} · остаток {x.StockLabel}"))
            .ToList();
    }

    public event Action<CompleteInput?>? CloseRequested;

    public string OrderNumber { get; }
    public IReadOnlyList<ChoiceOption> MaterialOptions { get; }
    public ObservableCollection<CompleteMaterialRow> Materials { get; } = [];

    [ObservableProperty]
    private string report = "";

    [ObservableProperty]
    private string actualEndText = "";

    public bool CanAddMaterial => MaterialOptions.Count > 0;

    [RelayCommand]
    private void AddMaterial()
    {
        if (CanAddMaterial)
            Materials.Add(new CompleteMaterialRow(MaterialOptions));
    }

    [RelayCommand]
    private void RemoveMaterial(CompleteMaterialRow? row)
    {
        if (row is not null)
            Materials.Remove(row);
    }

    [RelayCommand]
    private async Task SubmitAsync()
    {
        if (IsBusy)
            return;
        ClearMessages();
        if (string.IsNullOrWhiteSpace(Report))
        {
            ErrorMessage = "Опишите выполненные работы";
            return;
        }
        if (Report.Trim().Length > 5000)
        {
            ErrorMessage = "Отчёт не должен превышать 5000 символов";
            return;
        }

        try
        {
            DateTimeOffset? actualEnd = null;
            if (!string.IsNullOrWhiteSpace(ActualEndText))
            {
                var values = new Dictionary<string, string?> { ["actualEnd"] = ActualEndText };
                actualEnd = FormValues.OptionalInstant(values, "actualEnd", "Фактическое окончание");
            }

            var rows = new List<CompleteMaterialInput>();
            foreach (var row in Materials)
            {
                if (row.SelectedOption is null || string.IsNullOrWhiteSpace(row.SelectedOption.Value))
                    continue;
                if (!decimal.TryParse(row.Quantity.Replace(',', '.'), System.Globalization.NumberStyles.Number,
                        System.Globalization.CultureInfo.InvariantCulture, out var quantity) || quantity <= 0)
                    throw new FormatException("Количество материала должно быть положительным числом");
                rows.Add(new CompleteMaterialInput(row.SelectedOption.Value, quantity));
            }

            await Task.CompletedTask;
            CloseRequested?.Invoke(new CompleteInput(Report.Trim(), rows, actualEnd));
        }
        catch (FormatException ex)
        {
            ErrorMessage = ex.Message;
        }
    }

    [RelayCommand]
    private void Cancel() => CloseRequested?.Invoke(null);
}
