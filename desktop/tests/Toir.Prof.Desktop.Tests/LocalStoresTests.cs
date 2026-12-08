using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;
using Xunit;

namespace Toir.Prof.Desktop.Tests;

public sealed class LocalStoresTests
{
    [Fact]
    public void OperationQueue_AddPersistsAndDeduplicatesRecentInput()
    {
        var directory = TempDirectory();
        try
        {
            var queue = new OperationQueue(Path.Combine(directory, "queue.json"));
            var input = new WorkOrderInput
            {
                EquipmentId = "EQ-001",
                Type = "planned",
                Description = "Заменить подшипник"
            };

            var first = queue.Add(input, "Заявка на ТО");
            var duplicate = queue.Add(input, "Повторная заявка");

            Assert.Equal(first.Id, duplicate.Id);
            var items = queue.Load();
            Assert.Single(items);
            Assert.Equal("Заявка на ТО", items[0].Label);
            Assert.True(File.Exists(queue.FilePath));
        }
        finally
        {
            Delete(directory);
        }
    }

    [Fact]
    public void OperationQueue_RemoveAndClearDeletePersistedItems()
    {
        var directory = TempDirectory();
        try
        {
            var queue = new OperationQueue(Path.Combine(directory, "queue.json"));
            var input = new WorkOrderInput { EquipmentId = "EQ-001", Type = "planned", Description = "Работы" };
            var item = queue.Add(input, "Заявка");

            queue.Remove(item.Id);
            Assert.Empty(queue.Load());

            queue.Add(input, "Заявка");
            queue.Clear();
            Assert.Empty(queue.Load());
            Assert.False(File.Exists(queue.FilePath));
        }
        finally
        {
            Delete(directory);
        }
    }

    [Fact]
    public void OperationQueue_MalformedFileIsTreatedAsEmpty()
    {
        var directory = TempDirectory();
        try
        {
            var path = Path.Combine(directory, "queue.json");
            File.WriteAllText(path, "{ not json");
            var queue = new OperationQueue(path);

            Assert.Empty(queue.Load());
        }
        finally
        {
            Delete(directory);
        }
    }

    [Fact]
    public void FormDraftStore_SaveLoadRemoveRoundTrip()
    {
        var directory = TempDirectory();
        try
        {
            var store = new FormDraftStore(directory);
            var values = new Dictionary<string, string?>
            {
                ["equipment"] = "EQ-001",
                ["note"] = null
            };

            Assert.False(store.Has("equipment-create"));
            Assert.Null(store.Load("equipment-create"));
            Assert.True(store.Save("equipment-create", values));

            Assert.True(store.Has("equipment-create"));
            var loaded = store.Load("equipment-create");
            Assert.NotNull(loaded);
            Assert.Equal("EQ-001", loaded!["equipment"]);
            Assert.Null(loaded["note"]);

            store.Remove("equipment-create");
            Assert.False(store.Has("equipment-create"));
            Assert.Null(store.Load("equipment-create"));
        }
        finally
        {
            Delete(directory);
        }
    }

    [Fact]
    public void FormDraftStore_SanitizesKeyIntoSingleFile()
    {
        var directory = TempDirectory();
        try
        {
            var store = new FormDraftStore(directory);
            Assert.True(store.Save("work-order/create:1", new Dictionary<string, string?> { ["a"] = "b" }));

            var files = Directory.GetFiles(directory, "*.json");
            Assert.Single(files);
            Assert.Equal("work-order_create_1.json", Path.GetFileName(files[0]));
        }
        finally
        {
            Delete(directory);
        }
    }

    private static string TempDirectory()
    {
        var path = Path.Combine(Path.GetTempPath(), "toir-store-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(path);
        return path;
    }

    private static void Delete(string directory)
    {
        if (Directory.Exists(directory))
            Directory.Delete(directory, recursive: true);
    }
}
