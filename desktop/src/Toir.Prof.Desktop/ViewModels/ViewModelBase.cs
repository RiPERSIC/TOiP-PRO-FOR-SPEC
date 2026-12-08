using CommunityToolkit.Mvvm.ComponentModel;

namespace Toir.Prof.Desktop.ViewModels;

public abstract partial class ViewModelBase : ObservableObject
{
    [ObservableProperty]
    private bool isBusy;

    [ObservableProperty]
    private string? errorMessage;

    [ObservableProperty]
    private string? statusMessage;

    public bool HasError => !string.IsNullOrWhiteSpace(ErrorMessage);

    public bool HasStatus => !string.IsNullOrWhiteSpace(StatusMessage);

    public bool IsNotBusy => !IsBusy;

    partial void OnIsBusyChanged(bool value) => OnPropertyChanged(nameof(IsNotBusy));

    partial void OnErrorMessageChanged(string? value) => OnPropertyChanged(nameof(HasError));

    partial void OnStatusMessageChanged(string? value) => OnPropertyChanged(nameof(HasStatus));

    protected void ClearMessages()
    {
        ErrorMessage = null;
        StatusMessage = null;
    }
}

public interface IParameterizedPage
{
    string? Parameter { get; set; }
}

public interface ITabbedPage
{
    string? Tab { get; set; }
}

/// <summary>Страница с периодическим обновлением (дашборд, график ТО).</summary>
public interface IAutoRefreshPage
{
    TimeSpan RefreshInterval { get; }

    Task AutoRefreshAsync(CancellationToken cancellationToken = default);
}

public abstract class PageViewModel : ViewModelBase
{
    public abstract string Title { get; }

    public virtual Task LoadAsync(CancellationToken cancellationToken = default) => Task.CompletedTask;
}
