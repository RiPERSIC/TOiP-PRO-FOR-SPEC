using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class MaterialsViewModel : PageViewModel, IParameterizedPage
{
    private readonly IApiClient _api;
    private readonly INavigationService _navigation;
    private readonly IDialogService _dialogs;
    private readonly SessionService _session;

    public MaterialsViewModel(IApiClient api, INavigationService navigation, IDialogService dialogs, SessionService session)
    {
        _api = api;
        _navigation = navigation;
        _dialogs = dialogs;
        _session = session;
    }

    public override string Title => "Материалы";

    public string? Parameter { get; set; }

    public ObservableCollection<Material> Items { get; } = [];
    public ObservableCollection<MaterialUsage> Usages { get; } = [];

    [ObservableProperty]
    private string search = "";

    [ObservableProperty]
    private bool lowStockOnly;

    [ObservableProperty]
    private Material? selectedMaterial;

    [ObservableProperty]
    private MaterialDetail? selectedDetail;

    [ObservableProperty]
    private bool hasSelection;

    [ObservableProperty]
    private bool hasUsages;

    [ObservableProperty]
    private bool isEmpty;

    public bool CanManage => _session.User?.CanManageDirectories == true;
    public string SelectedName => SelectedDetail?.Material.Name ?? SelectedMaterial?.Name ?? "";
    public string SelectedStock => SelectedDetail?.Material.StockLabel ?? SelectedMaterial?.StockLabel ?? "";
    public string SelectedMinStock => SelectedDetail?.Material.MinQuantity.ToString("0.###") ?? "";
    public string SelectedPrice => SelectedDetail?.Material.Price.ToString("0.##") ?? "";
    public string SelectedPlace => SelectedDetail?.Material.StoragePlace ?? SelectedMaterial?.StoragePlace ?? "—";
    public string SelectedSupplier => SelectedDetail?.Material.Supplier ?? SelectedMaterial?.Supplier ?? "—";
    public string SelectedCode => SelectedDetail?.Material.Code ?? SelectedMaterial?.Code ?? "—";
    public string SelectedValue => SelectedDetail?.Material.StockValue.ToString("0.##") ?? "";

    public override async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        if (IsBusy)
            return;
        IsBusy = true;
        ClearMessages();
        try
        {
            var items = await _api.GetMaterialsAsync(new MaterialQuery
            {
                Search = string.IsNullOrWhiteSpace(Search) ? null : Search.Trim(),
                LowStock = LowStockOnly
            }, cancellationToken);
            Items.Clear();
            foreach (var item in items)
                Items.Add(item);
            IsEmpty = Items.Count == 0;

            var toSelect = Parameter ?? SelectedMaterial?.Id;
            Parameter = null;
            var selected = toSelect is null ? null : Items.FirstOrDefault(x => x.Id == toSelect);
            if (selected is not null)
                await SelectCoreAsync(selected, cancellationToken);
            else
            {
                SelectedMaterial = null;
                SelectedDetail = null;
                Usages.Clear();
                HasSelection = false;
                HasUsages = false;
            }
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            IsEmpty = Items.Count == 0;
        }
        finally
        {
            IsBusy = false;
        }
    }

    [RelayCommand]
    private async Task SearchAsync() => await LoadAsync();

    [RelayCommand]
    private async Task ToggleLowStockAsync()
    {
        LowStockOnly = !LowStockOnly;
        await LoadAsync();
    }

    [RelayCommand]
    private async Task SelectMaterialAsync(Material? material)
    {
        if (material is null)
            return;
        try
        {
            await SelectCoreAsync(material);
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
        }
    }

    private async Task SelectCoreAsync(Material material, CancellationToken cancellationToken = default)
    {
        SelectedMaterial = material;
        var detail = await _api.GetMaterialDetailAsync(material.Id, cancellationToken);
        SelectedDetail = detail;
        Usages.Clear();
        foreach (var usage in detail.Usages)
            Usages.Add(usage);
        HasSelection = true;
        HasUsages = Usages.Count > 0;
        OnPropertyChanged(nameof(SelectedName));
        OnPropertyChanged(nameof(SelectedStock));
        OnPropertyChanged(nameof(SelectedMinStock));
        OnPropertyChanged(nameof(SelectedPrice));
        OnPropertyChanged(nameof(SelectedPlace));
        OnPropertyChanged(nameof(SelectedSupplier));
        OnPropertyChanged(nameof(SelectedCode));
        OnPropertyChanged(nameof(SelectedValue));
    }

    [RelayCommand]
    private void OpenOrder(MaterialUsage? usage)
    {
        if (usage is not null)
            _navigation.Navigate("work-order", usage.WorkOrderId);
    }

    [RelayCommand]
    private async Task CreateAsync()
    {
        if (!CanManage)
            return;
        string? createdId = null;
        var ok = await _dialogs.ShowFormAsync("Новый материал", BuildFields(null), async values =>
        {
            var material = await _api.CreateMaterialAsync(ToInput(values));
            createdId = material.Id;
            return null;
        }, "Добавить");
        if (ok)
        {
            StatusMessage = "Материал добавлен";
            Parameter = createdId;
            await LoadAsync();
        }
    }

    [RelayCommand]
    private async Task EditAsync()
    {
        if (!CanManage || SelectedMaterial is null)
            return;
        var material = SelectedDetail?.Material ?? SelectedMaterial;
        var ok = await _dialogs.ShowFormAsync("Редактирование материала", BuildFields(material), async values =>
        {
            await _api.UpdateMaterialAsync(material.Id, ToInput(values));
            return null;
        }, "Сохранить");
        if (ok)
        {
            StatusMessage = "Материал сохранён";
            Parameter = material.Id;
            await LoadAsync();
        }
    }

    partial void OnSelectedMaterialChanged(Material? value)
    {
        if (value is null && SelectedDetail is null)
            HasSelection = false;
    }

    partial void OnSelectedDetailChanged(MaterialDetail? value) => OnPropertyChanged(nameof(SelectedName));

    private static List<FormField> BuildFields(Material? material) =>
    [
        new() { Key = "name", Label = "Наименование", Required = true, Value = material?.Name },
        new() { Key = "code", Label = "Код", Value = material?.Code, Help = "Пусто — будет создан автоматически" },
        new() { Key = "unit", Label = "Единица измерения", Required = true, Value = material?.Unit, Placeholder = "шт, кг, л" },
        new() { Key = "quantity", Label = "Остаток", Kind = FieldKind.Number, Required = true, Value = material?.Quantity.ToString("0.###") },
        new() { Key = "minQuantity", Label = "Минимальный остаток", Kind = FieldKind.Number, Required = true, Value = material?.MinQuantity.ToString("0.###") },
        new() { Key = "price", Label = "Цена, ₽", Kind = FieldKind.Number, Required = true, Value = material?.Price.ToString("0.##") },
        new() { Key = "storagePlace", Label = "Место хранения", Value = material?.StoragePlace, Placeholder = "Склад №1" },
        new() { Key = "supplier", Label = "Поставщик", Value = material?.Supplier }
    ];

    private static MaterialInput ToInput(IReadOnlyDictionary<string, string?> values) => new()
    {
        Name = FormValues.Required(values, "name", "Наименование"),
        Code = FormValues.Text(values, "code"),
        Unit = FormValues.Required(values, "unit", "Единица измерения"),
        Quantity = FormValues.RequiredDecimal(values, "quantity", "Остаток"),
        MinQuantity = FormValues.RequiredDecimal(values, "minQuantity", "Минимальный остаток"),
        Price = FormValues.RequiredDecimal(values, "price", "Цена"),
        StoragePlace = FormValues.Text(values, "storagePlace"),
        Supplier = FormValues.Text(values, "supplier")
    };
}
