using System.Text.Json;
using System.Text.Json.Serialization;
using Toir.Prof.Desktop.Models;

namespace Toir.Prof.Desktop.Services;

public sealed class AppSettings
{
    public const string DefaultBaseUrl = "https://toip-pro-for-spec.onrender.com/api/v1";

    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private readonly string _path;

    public AppSettings(string? path = null)
    {
        _path = path ?? System.IO.Path.Combine(
            DesktopPaths.Root(Environment.SpecialFolder.ApplicationData),
            "settings.json");
    }

    public string BaseUrl { get; set; } = DefaultBaseUrl;
    public string? LastEmail { get; set; }
    public bool RememberUrl { get; set; } = true;
    public List<ReportTemplate> ReportTemplates { get; set; } = [];

    public string Path => _path;

    public void Load()
    {
        LoadFile();
        var overrideUrl = Environment.GetEnvironmentVariable("TOIR_API_URL");
        if (!string.IsNullOrWhiteSpace(overrideUrl))
            BaseUrl = NormalizeOrDefault(overrideUrl.Trim());
    }

    private void LoadFile()
    {
        try
        {
            if (!File.Exists(_path))
                return;
            var loaded = JsonSerializer.Deserialize<SettingsFile>(File.ReadAllText(_path), Options);
            if (loaded is null)
                return;
            RememberUrl = loaded.RememberUrl;
            BaseUrl = RememberUrl
                ? NormalizeOrDefault(loaded.BaseUrl)
                : DefaultBaseUrl;
            LastEmail = loaded.LastEmail;
            ReportTemplates = loaded.ReportTemplates ?? [];
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            BaseUrl = DefaultBaseUrl;
        }
    }

    public bool TrySave()
    {
        try
        {
            var directory = System.IO.Path.GetDirectoryName(_path);
            if (!string.IsNullOrEmpty(directory))
                Directory.CreateDirectory(directory);
            var payload = new SettingsFile(
                RememberUrl ? NormalizeOrDefault(BaseUrl) : DefaultBaseUrl,
                string.IsNullOrWhiteSpace(LastEmail) ? null : LastEmail.Trim(),
                RememberUrl,
                ReportTemplates);
            File.WriteAllText(_path, JsonSerializer.Serialize(payload, Options));
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    public static string NormalizeBaseUrl(string? input)
    {
        var text = (input ?? "").Trim();
        if (text.Length == 0)
            throw new FormatException("Укажите адрес API");
        if (text.Any(char.IsWhiteSpace))
            throw new FormatException("Адрес API не должен содержать пробелов");
        if (text.IndexOfAny(['@', '#', '?', '\\', '"']) >= 0)
            throw new FormatException("Адрес API содержит недопустимые символы");
        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri) || uri.Host.Length == 0)
            throw new FormatException("Укажите полный адрес API, например http://localhost:5188/api/v1");
        if (uri.Scheme is not ("http" or "https"))
            throw new FormatException("Поддерживаются только http:// и https://");
        if (!string.IsNullOrEmpty(uri.UserInfo))
            throw new FormatException("Адрес API не должен содержать логин или пароль");
        if (!string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment))
            throw new FormatException("Адрес API не должен содержать query или fragment");
        // Render redirects plain HTTP to HTTPS. For POST /auth/login that redirect
        // may change the method, so use the canonical endpoint before sending.
        if (uri.Scheme == "http" && uri.IsDefaultPort &&
            uri.Host.EndsWith(".onrender.com", StringComparison.OrdinalIgnoreCase))
            return "https://" + text["http://".Length..].TrimEnd('/');
        return text.TrimEnd('/');
    }

    public static string NormalizeOrDefault(string? input)
    {
        try
        {
            return NormalizeBaseUrl(input);
        }
        catch (FormatException)
        {
            return DefaultBaseUrl;
        }
    }

    public void SaveReportTemplates(IEnumerable<ReportTemplate> templates)
    {
        ReportTemplates = templates.ToList();
        TrySave();
    }

    private sealed record SettingsFile(
        string? BaseUrl,
        string? LastEmail,
        bool RememberUrl,
        List<ReportTemplate>? ReportTemplates = null);
}
