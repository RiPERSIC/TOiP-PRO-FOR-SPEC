using CommunityToolkit.Mvvm.ComponentModel;

namespace Toir.Prof.Desktop.Models;

public enum FieldKind
{
    Text,
    Password,
    Multiline,
    Number,
    Date,
    Bool,
    Choice
}

public sealed record ChoiceOption(string Value, string Label);

public sealed partial class FormField : ObservableObject
{
    public required string Key { get; init; }
    public required string Label { get; init; }
    public string? Placeholder { get; init; }
    public string? Help { get; init; }
    public bool Required { get; init; }
    public bool IsReadOnly { get; init; }
    public FieldKind Kind { get; init; } = FieldKind.Text;

    [ObservableProperty]
    private string? value;

    [ObservableProperty]
    private ChoiceOption? selectedOption;

    [ObservableProperty]
    private bool boolValue;

    public List<ChoiceOption> Options { get; init; } = [];

    public string? EffectiveValue => Kind switch
    {
        FieldKind.Bool => BoolValue ? "true" : "false",
        FieldKind.Choice => SelectedOption?.Value,
        _ => Value?.Trim()
    };

    public bool IsTextLike => Kind is FieldKind.Text or FieldKind.Number or FieldKind.Date;
    public string LabelText => Required ? Label + " *" : Label;
    public bool HasHelp => !string.IsNullOrWhiteSpace(Help);
    public bool IsMultiline => Kind == FieldKind.Multiline;
    public bool IsPassword => Kind == FieldKind.Password;
    public bool IsDate => Kind == FieldKind.Date;
    public bool IsChoice => Kind == FieldKind.Choice;
    public bool IsBool => Kind == FieldKind.Bool;
    public bool IsEditable => !IsReadOnly;

    partial void OnSelectedOptionChanged(ChoiceOption? value) => OnPropertyChanged(nameof(EffectiveValue));

    partial void OnValueChanged(string? value) => OnPropertyChanged(nameof(EffectiveValue));

    partial void OnBoolValueChanged(bool value) => OnPropertyChanged(nameof(EffectiveValue));
}
