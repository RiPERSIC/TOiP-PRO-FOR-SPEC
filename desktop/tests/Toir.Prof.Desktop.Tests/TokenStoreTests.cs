using Toir.Prof.Desktop.Services;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

/// <summary>DL-04: сохранение сессии «Запомнить меня» без пароля.</summary>
public sealed class TokenStoreTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "toir-token-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        try
        {
            if (Directory.Exists(_directory))
                Directory.Delete(_directory, recursive: true);
        }
        catch (IOException)
        {
        }
        catch (UnauthorizedAccessException)
        {
        }
    }

    [Fact]
    public void Save_and_load_roundtrip_keeps_tokens_user_and_url()
    {
        var store = new TokenStore(Path.Combine(_directory, "session.bin"));
        var login = TestData.Login();

        Assert.False(store.HasSession);
        Assert.True(store.Save("http://localhost:5188/api/v1", login));
        Assert.True(store.HasSession);

        var restored = store.Load();

        Assert.NotNull(restored);
        Assert.Equal("http://localhost:5188/api/v1", restored!.BaseUrl);
        Assert.Equal(login.AccessToken, restored.Result.AccessToken);
        Assert.Equal(login.RefreshToken, restored.Result.RefreshToken);
        Assert.Equal(login.User.Email, restored.Result.User.Email);
        Assert.Equal(login.User.Role, restored.Result.User.Role);
    }

    [Fact]
    public void Clear_removes_saved_session()
    {
        var store = new TokenStore(Path.Combine(_directory, "session.bin"));
        store.Save("http://localhost/api/v1", TestData.Login());

        store.Clear();

        Assert.False(store.HasSession);
        Assert.Null(store.Load());
    }

    [Fact]
    public void Load_ignores_corrupted_file_and_deletes_it()
    {
        var path = Path.Combine(_directory, "session.bin");
        Directory.CreateDirectory(_directory);
        File.WriteAllText(path, "not-a-session");
        var store = new TokenStore(path);

        var restored = store.Load();

        Assert.Null(restored);
        Assert.False(File.Exists(path));
    }
}
