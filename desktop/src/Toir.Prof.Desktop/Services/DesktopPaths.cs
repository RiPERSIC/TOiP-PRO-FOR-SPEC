namespace Toir.Prof.Desktop.Services;

public static class DesktopPaths
{
    // Test runs can isolate settings, sessions and drafts without touching the user's profile.
    public static string Root(Environment.SpecialFolder folder) =>
        Environment.GetEnvironmentVariable("TOIR_DESKTOP_DATA_DIR") is { Length: > 0 } path
            ? Path.GetFullPath(path)
            : Path.Combine(Environment.GetFolderPath(folder), "ToirProf");
}
