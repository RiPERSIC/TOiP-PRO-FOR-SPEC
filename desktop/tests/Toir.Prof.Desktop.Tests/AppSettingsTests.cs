using Toir.Prof.Desktop.Services;
using Xunit;

[assembly: CollectionBehavior(DisableTestParallelization = true)]

namespace Toir.Prof.Desktop.Tests;

public sealed class AppSettingsTests
{
    [Fact]
    public void Render_http_url_uses_https_before_authentication()
    {
        Assert.Equal(
            "https://toip-pro-for-spec.onrender.com/api/v1",
            AppSettings.NormalizeBaseUrl("http://toip-pro-for-spec.onrender.com/api/v1"));
        Assert.Equal(
            "http://127.0.0.1:5188/api/v1",
            AppSettings.NormalizeBaseUrl("http://127.0.0.1:5188/api/v1"));
    }

    [Fact]
    public void EnvironmentOverridesSavedUrl()
    {
        var path = Path.Combine(Path.GetTempPath(), "toir-settings-" + Guid.NewGuid().ToString("N") + ".json");
        try
        {
            var saved = new AppSettings(path) { RememberUrl = true, BaseUrl = "http://old-host:8000/api/v1" };
            Assert.True(saved.TrySave());

            Environment.SetEnvironmentVariable("TOIR_API_URL", "http://127.0.0.1:5188/api/v1");
            var loaded = new AppSettings(path);
            loaded.Load();

            Assert.Equal("http://127.0.0.1:5188/api/v1", loaded.BaseUrl);
        }
        finally
        {
            Environment.SetEnvironmentVariable("TOIR_API_URL", null);
            if (File.Exists(path))
                File.Delete(path);
        }
    }

    [Fact]
    public void InvalidEnvironmentUrlFallsBackToDefault()
    {
        var path = Path.Combine(Path.GetTempPath(), "toir-settings-" + Guid.NewGuid().ToString("N") + ".json");
        try
        {
            Environment.SetEnvironmentVariable("TOIR_API_URL", "not a url");
            var loaded = new AppSettings(path);
            loaded.Load();

            Assert.Equal(AppSettings.DefaultBaseUrl, loaded.BaseUrl);
        }
        finally
        {
            Environment.SetEnvironmentVariable("TOIR_API_URL", null);
        }
    }
}
