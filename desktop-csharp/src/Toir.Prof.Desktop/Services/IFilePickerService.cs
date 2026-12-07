namespace Toir.Prof.Desktop.Services;

public interface IFilePickerService
{
    Task<bool> SaveFileAsync(byte[] content, string suggestedName, string mimeType, CancellationToken cancellationToken = default);
}
