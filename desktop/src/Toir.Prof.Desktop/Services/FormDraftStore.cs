using System.Text.Json;

namespace Toir.Prof.Desktop.Services;

public sealed record FormDraftOptions(string Key, string Title);

/// <summary>Локальные черновики модальных форм (JSON в %LOCALAPPDATA%\ToirProf\drafts).</summary>
public sealed class FormDraftStore
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly string _directory;

    public FormDraftStore(string? directory = null)
    {
        _directory = directory ?? Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "ToirProf",
            "drafts");
    }

    public string DirectoryPath => _directory;

    public bool Has(string key) => File.Exists(PathFor(key));

    public bool Save(string key, IReadOnlyDictionary<string, string?> values)
    {
        try
        {
            System.IO.Directory.CreateDirectory(_directory);
            var payload = values.ToDictionary(x => x.Key, x => x.Value);
            File.WriteAllText(PathFor(key), JsonSerializer.Serialize(payload, Options));
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            DesktopLog.Warn($"Не удалось сохранить черновик формы {key}", ex);
            return false;
        }
    }

    public Dictionary<string, string?>? Load(string key)
    {
        try
        {
            var path = PathFor(key);
            if (!File.Exists(path))
                return null;
            return JsonSerializer.Deserialize<Dictionary<string, string?>>(File.ReadAllText(path), Options);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            DesktopLog.Warn($"Не удалось прочитать черновик формы {key}", ex);
            return null;
        }
    }

    public void Remove(string key)
    {
        try
        {
            var path = PathFor(key);
            if (File.Exists(path))
                File.Delete(path);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            DesktopLog.Warn($"Не удалось удалить черновик формы {key}", ex);
        }
    }

    private string PathFor(string key)
    {
        var safe = new string(key.Select(c => char.IsLetterOrDigit(c) || c is '-' or '_' ? c : '_').ToArray());
        return Path.Combine(_directory, safe + ".json");
    }
}
