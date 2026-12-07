using System.Globalization;

namespace Toir.Prof.Desktop.Services;

public static class FormValues
{
    private static readonly TimeSpan MoscowOffset = TimeSpan.FromHours(3);
    private static readonly string[] DateFormats = ["dd.MM.yyyy", "d.M.yyyy", "yyyy-MM-dd"];
    private static readonly string[] InstantFormats =
    [
        "dd.MM.yyyy HH:mm",
        "d.M.yyyy H:mm",
        "yyyy-MM-dd HH:mm",
        "yyyy-MM-ddTHH:mm",
        "yyyy-MM-ddTHH:mm:ss"
    ];

    public static string? Text(IReadOnlyDictionary<string, string?> values, string key)
    {
        return values.TryGetValue(key, out var value) && !string.IsNullOrWhiteSpace(value) ? value.Trim() : null;
    }

    public static string Required(IReadOnlyDictionary<string, string?> values, string key, string label)
    {
        return Text(values, key) ?? throw new FormatException($"Заполните поле «{label}»");
    }

    public static int RequiredInt(IReadOnlyDictionary<string, string?> values, string key, string label)
    {
        var text = Required(values, key, label).Replace(',', '.');
        if (!int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out var value))
            throw new FormatException($"Поле «{label}»: укажите целое число");
        return value;
    }

    public static decimal RequiredDecimal(IReadOnlyDictionary<string, string?> values, string key, string label)
    {
        var text = Required(values, key, label).Replace(',', '.');
        if (!decimal.TryParse(text, NumberStyles.Number, CultureInfo.InvariantCulture, out var value))
            throw new FormatException($"Поле «{label}»: укажите число");
        return value;
    }

    public static decimal? OptionalDecimal(IReadOnlyDictionary<string, string?> values, string key, string label)
    {
        var text = Text(values, key);
        if (text is null)
            return null;
        if (!decimal.TryParse(text.Replace(',', '.'), NumberStyles.Number, CultureInfo.InvariantCulture, out var value))
            throw new FormatException($"Поле «{label}»: укажите число");
        return value;
    }

    public static DateOnly? OptionalDate(IReadOnlyDictionary<string, string?> values, string key, string label)
    {
        var text = Text(values, key);
        if (text is null)
            return null;
        if (!DateOnly.TryParseExact(text, DateFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
            throw new FormatException($"Поле «{label}»: дата в формате ДД.ММ.ГГГГ");
        return date;
    }

    public static DateOnly RequiredDate(IReadOnlyDictionary<string, string?> values, string key, string label) =>
        OptionalDate(values, key, label) ?? throw new FormatException($"Заполните поле «{label}»");

    public static DateTimeOffset? OptionalInstant(IReadOnlyDictionary<string, string?> values, string key, string label)
    {
        var text = Text(values, key);
        if (text is null)
            return null;
        if (DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.None, out var withZone) &&
            (text.Contains('+') || text.EndsWith('Z') || text.LastIndexOf('-') > 8))
            return withZone;
        if (!DateTime.TryParseExact(text, InstantFormats, CultureInfo.InvariantCulture, DateTimeStyles.None, out var local))
            throw new FormatException($"Поле «{label}»: дата и время в формате ДД.ММ.ГГГГ ЧЧ:ММ");
        return new DateTimeOffset(local, MoscowOffset);
    }

    public static bool Flag(IReadOnlyDictionary<string, string?> values, string key) =>
        values.TryGetValue(key, out var value) && bool.TryParse(value, out var flag) && flag;

    public static string? FormatInstant(DateTimeOffset? value) =>
        value?.ToOffset(MoscowOffset).ToString("dd.MM.yyyy HH:mm", CultureInfo.InvariantCulture);

    public static string? FormatDate(DateOnly? value) =>
        value?.ToString("dd.MM.yyyy", CultureInfo.InvariantCulture);
}
