using System.Globalization;
using Avalonia.Data.Converters;
using Avalonia.Media;

namespace Toir.Prof.Desktop.Converters;

public sealed class PriorityToBrushConverter : IValueConverter
{
    private static readonly IBrush Low = new SolidColorBrush(Color.Parse("#6B7280"));
    private static readonly IBrush Medium = new SolidColorBrush(Color.Parse("#1F5F8B"));
    private static readonly IBrush High = new SolidColorBrush(Color.Parse("#A85A00"));
    private static readonly IBrush Critical = new SolidColorBrush(Color.Parse("#B42318"));

    public object? Convert(object? value, Type targetType, object? parameter, CultureInfo culture) => value switch
    {
        "low" => Low,
        "medium" => Medium,
        "high" => High,
        "critical" => Critical,
        _ => Medium
    };

    public object? ConvertBack(object? value, Type targetType, object? parameter, CultureInfo culture) =>
        throw new NotSupportedException();
}
