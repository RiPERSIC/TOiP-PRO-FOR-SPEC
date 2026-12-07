using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class MenuItemViewModel : ObservableObject
{
    public MenuItemViewModel(string route, string label, Action<string> navigate, bool isVisible = true)
    {
        Route = route;
        Label = label;
        IsVisible = isVisible;
        OpenCommand = new RelayCommand(() => navigate(route));
    }

    public string Route { get; }
    public string Label { get; }
    public bool IsVisible { get; }
    public IRelayCommand OpenCommand { get; }

    [ObservableProperty]
    private bool isSelected;
}
