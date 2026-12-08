namespace Toir.Prof.Desktop.Services;

/// <summary>
/// Простой потокобезопасный файловый журнал приложения.
/// Путь по умолчанию: %LOCALAPPDATA%\ToirProf\logs\desktop.log.
/// </summary>
public static class DesktopLog
{
    private static readonly object Gate = new();

    public static string DefaultPath => System.IO.Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "ToirProf",
        "logs",
        "desktop.log");

    /// <summary>Путь журнала. Меняется в тестах, в приложении используется значение по умолчанию.</summary>
    public static string FilePath { get; set; } = DefaultPath;

    public static void Info(string message) => Write("INFO", message, null);

    public static void Warn(string message, Exception? exception = null) => Write("WARN", message, exception);

    public static void Error(string message, Exception? exception = null) => Write("ERROR", message, exception);

    private static void Write(string level, string message, Exception? exception)
    {
        var line = $"{DateTimeOffset.Now:yyyy-MM-dd HH:mm:ss.fff zzz} [{level}] {message}";
        if (exception is not null)
            line += Environment.NewLine + exception;
        line += Environment.NewLine;

        try
        {
            lock (Gate)
            {
                var directory = System.IO.Path.GetDirectoryName(FilePath);
                if (!string.IsNullOrEmpty(directory))
                    Directory.CreateDirectory(directory);
                File.AppendAllText(FilePath, line);
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or NotSupportedException or ArgumentException)
        {
            // Журнал не должен быть причиной падения приложения.
        }
    }
}
