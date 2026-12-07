using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class NotificationsViewModel : PageViewModel
{
    private readonly IApiClient _api;
    private readonly INavigationService _navigation;

    public NotificationsViewModel(IApiClient api, INavigationService navigation)
    {
        _api = api;
        _navigation = navigation;
    }

    public override string Title => "Уведомления";

    public ObservableCollection<Notification> Items { get; } = [];

    [ObservableProperty]
    private bool unreadOnly;

    [ObservableProperty]
    private bool isEmpty;

    [ObservableProperty]
    private int unreadCount;

    public string CountLabel => $"Непрочитанных: {UnreadCount}";

    partial void OnUnreadCountChanged(int value) => OnPropertyChanged(nameof(CountLabel));

    public override async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        if (IsBusy)
            return;
        IsBusy = true;
        ClearMessages();
        try
        {
            var items = await _api.GetNotificationsAsync(UnreadOnly, cancellationToken);
            Items.Clear();
            foreach (var item in items)
                Items.Add(item);
            UnreadCount = Items.Count(x => !x.IsRead);
            IsEmpty = Items.Count == 0;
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
    private async Task ToggleUnreadAsync()
    {
        UnreadOnly = !UnreadOnly;
        await LoadAsync();
    }

    [RelayCommand]
    private async Task MarkReadAsync(Notification? notification)
    {
        if (notification is null || notification.IsRead)
            return;
        try
        {
            var updated = await _api.MarkNotificationReadAsync(notification.Id);
            var index = Items.IndexOf(notification);
            if (index >= 0)
                Items[index] = updated;
            UnreadCount = Items.Count(x => !x.IsRead);
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
        }
    }

    [RelayCommand]
    private async Task MarkAllAsync()
    {
        try
        {
            var updated = await _api.MarkAllNotificationsReadAsync();
            _ = updated;
            await LoadAsync();
            StatusMessage = "Все уведомления отмечены прочитанными";
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
        }
    }

    [RelayCommand]
    private async Task OpenAsync(Notification? notification)
    {
        if (notification is null)
            return;
        if (!notification.IsRead)
            await MarkReadAsync(notification);
        var (route, id) = LinkRouter.Parse(notification.Link);
        _navigation.Navigate(route, id);
    }
}
