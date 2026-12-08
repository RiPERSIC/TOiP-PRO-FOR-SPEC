using Toir.Prof.Desktop.Models;

namespace Toir.Prof.Desktop.Services;

public sealed class SessionService
{
    private readonly object _gate = new();
    private readonly TokenStore? _tokens;
    private string _accessToken = "";
    private string _refreshToken = "";
    private User? _user;

    public SessionService(TokenStore? tokens = null)
    {
        _tokens = tokens;
    }

    public string BaseUrl { get; private set; } = AppSettings.DefaultBaseUrl;

    /// <summary>Признак «Запомнить меня»: включает сохранение токенов через DPAPI.</summary>
    public bool RememberMe { get; set; }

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

    public event Action? TokensChanged;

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
        Persist(result);
        if (!RememberMe)
            _tokens?.Clear();
        TokensChanged?.Invoke();
    }

    /// <summary>Восстановление сессии при запуске: токены сразу считаются «запомненными».</summary>
    public void Restore(string baseUrl, LoginResult result)
    {
        RememberMe = true;
        lock (_gate)
        {
            BaseUrl = baseUrl;
            _accessToken = result.AccessToken;
            _refreshToken = result.RefreshToken;
            _user = result.User;
        }
        Persist(result);
        TokensChanged?.Invoke();
    }

    public void UpdateTokens(LoginResult result)
    {
        lock (_gate)
        {
            _accessToken = result.AccessToken;
            _refreshToken = result.RefreshToken;
            _user = result.User;
        }
        Persist(result);
        TokensChanged?.Invoke();
    }

    public void Clear()
    {
        var remember = RememberMe;
        lock (_gate)
        {
            _accessToken = "";
            _refreshToken = "";
            _user = null;
        }
        if (remember)
            _tokens?.Clear();
        TokensChanged?.Invoke();
    }

    public void NotifyExpired() => SessionExpired?.Invoke();

    private void Persist(LoginResult result)
    {
        if (!RememberMe || _tokens is null)
            return;
        _tokens.Save(BaseUrl, result);
    }
}
