using Toir.Prof.Desktop.Models;

namespace Toir.Prof.Desktop.Services;

public sealed class SessionService
{
    private readonly object _gate = new();
    private string _accessToken = "";
    private string _refreshToken = "";
    private User? _user;

    public string BaseUrl { get; private set; } = AppSettings.DefaultBaseUrl;

    public string AccessToken
    {
        get { lock (_gate) return _accessToken; }
    }

    public string RefreshToken
    {
        get { lock (_gate) return _refreshToken; }
    }

    public User? User
    {
        get { lock (_gate) return _user; }
    }

    public bool IsAuthenticated
    {
        get { lock (_gate) return _user is not null && _accessToken.Length > 0; }
    }

    public string Role => User?.Role ?? "";

    public event Action? SessionExpired;

    public void SetBaseUrl(string baseUrl)
    {
        lock (_gate) BaseUrl = baseUrl;
    }

    public void SetLogin(string baseUrl, LoginResult result)
    {
        lock (_gate)
        {
            BaseUrl = baseUrl;
            _accessToken = result.AccessToken;
            _refreshToken = result.RefreshToken;
            _user = result.User;
        }
    }

    public void UpdateTokens(LoginResult result)
    {
        lock (_gate)
        {
            _accessToken = result.AccessToken;
            _refreshToken = result.RefreshToken;
            _user = result.User;
        }
    }

    public void Clear()
    {
        lock (_gate)
        {
            _accessToken = "";
            _refreshToken = "";
            _user = null;
        }
    }

    public void NotifyExpired() => SessionExpired?.Invoke();
}
