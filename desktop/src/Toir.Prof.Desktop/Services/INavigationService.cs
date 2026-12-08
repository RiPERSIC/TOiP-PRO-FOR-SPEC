namespace Toir.Prof.Desktop.Services;

public interface INavigationService
{
    event Action<string, string?, string?>? NavigateRequested;

    string? CurrentRoute { get; }

    void Navigate(string route, string? id = null, string? tab = null);
}

public sealed class NavigationService : INavigationService
{
    public event Action<string, string?, string?>? NavigateRequested;

    public string? CurrentRoute { get; private set; }

    public void Navigate(string route, string? id = null, string? tab = null)
    {
        CurrentRoute = route;
        NavigateRequested?.Invoke(route, id, tab);
    }
}
