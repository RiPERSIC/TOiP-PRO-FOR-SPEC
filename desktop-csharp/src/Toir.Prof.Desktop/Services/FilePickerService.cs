using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Platform.Storage;

namespace Toir.Prof.Desktop.Services;

public sealed class FilePickerService : IFilePickerService
{
    public async Task<bool> SaveFileAsync(byte[] content, string suggestedName, string mimeType, CancellationToken cancellationToken = default)
    {
        var owner = FindOwner();
        var topLevel = owner is null ? null : TopLevel.GetTopLevel(owner);
        if (topLevel is null)
            return false;

        var extension = Path.GetExtension(suggestedName).TrimStart('.');
        var file = await topLevel.StorageProvider.SaveFilePickerAsync(new FilePickerSaveOptions
        {
            Title = "Сохранить отчёт",
            SuggestedFileName = suggestedName,
            DefaultExtension = extension,
            ShowOverwritePrompt = true,
            FileTypeChoices =
            [
                new FilePickerFileType("Отчёт")
                {
                    Patterns = [$"*.{extension}"],
                    MimeTypes = [mimeType]
                }
            ]
        });
        if (file is null)
            return false;

        await using var stream = await file.OpenWriteAsync();
        await stream.WriteAsync(content, cancellationToken);
        return true;
    }

    private static Window? FindOwner()
    {
        if (Application.Current?.ApplicationLifetime is not IClassicDesktopStyleApplicationLifetime desktop)
            return null;
        return desktop.Windows.FirstOrDefault(x => x.IsActive)
            ?? desktop.MainWindow
            ?? desktop.Windows.FirstOrDefault(x => x.IsVisible);
    }
}
