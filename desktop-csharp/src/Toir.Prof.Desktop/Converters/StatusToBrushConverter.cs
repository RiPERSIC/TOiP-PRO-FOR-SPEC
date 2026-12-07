using System.Globalization;
using Avalonia.Data.Converters;
using Avalonia.Media;

namespace Toir.Prof.Desktop.Converters;

public sealed class StatusToBrushConverter : IValueConverter
{
    private static readonly Dictionary<string, IBrush> Cache = new()
    {
        ["created"] = Brush("#8A6116"),
        ["assigned"] = Brush("#1F5F8B"),
        ["in_progress"] = Brush("#176B4D"),
        ["awaiting_parts"] = Brush("#A85A00"),
        ["completed"] = Brush("#4C4F9C"),
        ["closed"] = Brush("#4A5568"),
        ["canceled"] = Brush("#9B2C2C"),
        ["overdue"] = Brush("#B42318"),
        ["active"] = Brush("#176B4D"),
        ["repair"] = Brush("#A85A00"),
        ["idle"] = Brush("#6B7280"),
        ["decommissioned"] = Brush("#374151"),
        ["planned"] = Brush("#1F5F8B"),
        ["done"] = Brush("#176B4D"),
        ["critical"] = Brush("#B42318"),
        ["warning"] = Brush("#A85A00"),
        ["info"] = Brush("#1F5F8B")
    };

    public object? Convert(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        value is string key && Cache.TryGetValue(key, out var brush) ? brush : Brush("#374151");

    public object? ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();

    private static IBrush Brush(string color) => new SolidColorBrush(Color.Parse(color));
}
