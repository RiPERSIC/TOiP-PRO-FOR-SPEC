using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class AuditViewModel : PageViewModel
{
    private readonly IApiClient _api;

    public AuditViewModel(IApiClient api)
    {
        _api = api;
    }

    public override string Title => "Аудит";

    public ObservableCollection<AuditEntry> Items { get; } = [];

    [ObservableProperty]
    private string entity = "";

    [ObservableProperty]
    private string entityId = "";

    [ObservableProperty]
    private int page = 1;

    [ObservableProperty]
    private int pageSize = 25;

    [ObservableProperty]
    private int total;

    [ObservableProperty]
    private int totalPages = 1;

    [ObservableProperty]
    private bool isEmpty;

    [ObservableProperty]
    private AuditEntry? selectedEntry;

    [ObservableProperty]
    private bool hasSelection;

    public bool HasNext => Page < TotalPages;
    public bool HasPrevious => Page > 1;
    public string PageLabel => $"{Page} / {TotalPages}";
    public string TotalLabel => $"Всего: {Total}";

    public override async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        if (IsBusy)
            return;
        IsBusy = true;
        ClearMessages();
        try
        {
            var result = await _api.GetAuditAsync(
                string.IsNullOrWhiteSpace(Entity) ? null : Entity.Trim(),
                string.IsNullOrWhiteSpace(EntityId) ? null : EntityId.Trim(),
                Page,
                PageSize,
                cancellationToken);
            Page = result.Page;
            Items.Clear();
            foreach (var item in result.Items)
                Items.Add(item);
            Total = result.Total;
            TotalPages = result.TotalPages;
            IsEmpty = Items.Count == 0;
            SelectedEntry = null;
            HasSelection = false;
            OnPropertyChanged(nameof(HasNext));
            OnPropertyChanged(nameof(HasPrevious));
            OnPropertyChanged(nameof(PageLabel));
            OnPropertyChanged(nameof(TotalLabel));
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
    private async Task SearchAsync()
    {
        Page = 1;
        await LoadAsync();
    }

    [RelayCommand]
    private async Task ResetFiltersAsync()
    {
        Entity = "";
        EntityId = "";
        Page = 1;
        await LoadAsync();
    }

    [RelayCommand]
    private async Task NextPageAsync()
    {
        if (HasNext)
        {
            Page++;
            await LoadAsync();
        }
    }

    [RelayCommand]
    private async Task PreviousPageAsync()
    {
        if (HasPrevious)
        {
            Page--;
            await LoadAsync();
        }
    }

    [RelayCommand]
    private void Select(AuditEntry? entry) => SelectedEntry = entry;

    partial void OnSelectedEntryChanged(AuditEntry? value) => HasSelection = value is not null;
}
