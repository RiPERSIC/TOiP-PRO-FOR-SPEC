using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class SessionServiceTests
{
    [Fact]
    public void Login_sets_tokens_user_and_base_url()
    {
        var session = new SessionService();

        session.SetLogin("http://localhost:8000/api/v1", new LoginResult("a", "r", 3600, TestData.User()));

        Assert.True(session.IsAuthenticated);
        Assert.Equal("a", session.AccessToken);
        Assert.Equal("r", session.RefreshToken);
        Assert.Equal("admin", session.Role);
        Assert.Equal("http://localhost:8000/api/v1", session.BaseUrl);
    }

    [Fact]
    public void Update_tokens_keeps_user()
    {
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User("master")));

        session.UpdateTokens(new LoginResult("a2", "r2", 3600, TestData.User("master")));

        Assert.Equal("a2", session.AccessToken);
        Assert.Equal("r2", session.RefreshToken);
        Assert.Equal("master", session.Role);
    }

    [Fact]
    public void Clear_removes_authentication()
    {
        var session = new SessionService();
        session.SetLogin("http://localhost/api/v1", new LoginResult("a", "r", 3600, TestData.User()));

        session.Clear();

        Assert.False(session.IsAuthenticated);
        Assert.Equal("", session.AccessToken);
        Assert.Equal("", session.RefreshToken);
        Assert.Null(session.User);
    }

    [Fact]
    public void Expired_event_is_raised_on_demand()
    {
        var session = new SessionService();
        var raised = 0;
        session.SessionExpired += () => raised++;

        session.NotifyExpired();

        Assert.Equal(1, raised);
    }
}
