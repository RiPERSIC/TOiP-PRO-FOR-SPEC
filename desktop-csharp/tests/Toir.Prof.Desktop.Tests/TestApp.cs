using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Headless;
using Avalonia.Markup.Xaml;
using Avalonia.Markup.Xaml.Styling;
using Avalonia.Themes.Fluent;
using Toir.Prof.Desktop;

[assembly: AvaloniaTestApplication(typeof(Toir.Prof.Desktop.Tests.TestAppBuilder))]

namespace Toir.Prof.Desktop.Tests;

public static class TestAppBuilder
{
    public static AppBuilder BuildAvaloniaApp() =>
        AppBuilder.Configure<TestApp>()
            .UseHeadless(new AvaloniaHeadlessPlatformOptions());
}

public sealed class TestApp : Application
{
    public override void Initialize()
    {
        Resources.MergedDictionaries.Add(new ResourceInclude(new Uri("avares://Toir.Prof.Desktop/"))
        {
            Source = new Uri("avares://Toir.Prof.Desktop/Styles/Colors.axaml")
        });
        // Headless text rendering cannot synthesize bold from the bundled regular font.
        Resources["AppFont"] = Avalonia.Media.FontFamily.Default;
        Styles.Add(new FluentTheme());
        Styles.Add(new StyleInclude(new Uri("avares://Toir.Prof.Desktop/"))
        {
            Source = new Uri("avares://Avalonia.Controls.DataGrid/Themes/Fluent.xaml")
        });
        Styles.Add(new StyleInclude(new Uri("avares://Toir.Prof.Desktop/"))
        {
            Source = new Uri("avares://Toir.Prof.Desktop/Styles/Controls.axaml")
        });
        DataTemplates.Add(new ViewLocator());
    }

    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
            desktop.ShutdownMode = ShutdownMode.OnLastWindowClose;
        base.OnFrameworkInitializationCompleted();
    }
}
