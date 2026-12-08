using System.Text.Json;
using Toir.Prof.Desktop.Models;

namespace Toir.Prof.Desktop.Services;

public sealed record PendingWorkOrder(
    string Id,
    string Label,
    WorkOrderInput Input,
    DateTimeOffset CreatedAt);

/// <summary>
/// Очередь критических операций (создание заявки), сохранённая локально.
/// Отправка выполняется только по кнопке пользователя, без автоотправки.
/// </summary>
public sealed class OperationQueue
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private readonly string _path;
    private readonly object _gate = new();

    public OperationQueue(string? path = null)
    {
        _path = path ?? Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "ToirProf",
            "pending-orders.json");
    }

    public string FilePath => _path;

    public IReadOnlyList<PendingWorkOrder> Load()
    {
        lock (_gate)
        {
            try
            {
                if (!File.Exists(_path))
                    return [];
                return JsonSerializer.Deserialize<List<PendingWorkOrder>>(File.ReadAllText(_path), Options) ?? [];
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
            {
                DesktopLog.Warn("Не удалось прочитать очередь операций", ex);
                return [];
            }
        }
    }

    public PendingWorkOrder Add(WorkOrderInput input, string label)
    {
        lock (_gate)
        {
            var items = Load().ToList();
            var duplicate = items.FirstOrDefault(x =>
                x.Input.EquipmentId == input.EquipmentId &&
                x.Input.Description == input.Description &&
                x.Input.Type == input.Type &&
                DateTimeOffset.Now - x.CreatedAt < TimeSpan.FromMinutes(10));
            if (duplicate is not null)
                return duplicate;

            var item = new PendingWorkOrder(
                Guid.NewGuid().ToString("N"),
                label,
                input,
                DateTimeOffset.Now);
            items.Add(item);
            Save(items);
            return item;
        }
    }

    public void Remove(string id)
    {
        lock (_gate)
        {
            var items = Load().Where(x => x.Id != id).ToList();
            Save(items);
        }
    }

    public void Clear()
    {
        lock (_gate)
        {
            try
            {
                if (File.Exists(_path))
                    File.Delete(_path);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                DesktopLog.Warn("Не удалось очистить очередь операций", ex);
            }
        }
    }

    private void Save(List<PendingWorkOrder> items)
    {
        try
        {
            var directory = Path.GetDirectoryName(_path);
            if (!string.IsNullOrEmpty(directory))
                Directory.CreateDirectory(directory);
            File.WriteAllText(_path, JsonSerializer.Serialize(items, Options));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            DesktopLog.Warn("Не удалось сохранить очередь операций", ex);
        }
    }
}
