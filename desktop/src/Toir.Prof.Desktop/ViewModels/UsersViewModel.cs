using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed partial class UsersViewModel : PageViewModel
{
    private readonly IApiClient _api;
    private readonly IDialogService _dialogs;
    private readonly SessionService _session;

    public UsersViewModel(IApiClient api, IDialogService dialogs, SessionService session)
    {
        _api = api;
        _dialogs = dialogs;
        _session = session;
        RoleFilters =
        [
            new(null, "Все роли"),
            new("admin", "Администратор"),
            new("manager", "Руководитель"),
            new("engineer", "Инженер"),
            new("master", "Мастер цеха"),
            new("brigade_member", "Член бригады")
        ];
        SelectedRole = RoleFilters[0];
    }

    public override string Title => "Пользователи";

    public ObservableCollection<User> Items { get; } = [];
    public List<FilterOption> RoleFilters { get; }

    [ObservableProperty]
    private string search = "";

    [ObservableProperty]
    private FilterOption? selectedRole;

    [ObservableProperty]
    private bool isEmpty;

    public bool CanManage => _session.User?.Role == "admin";

    public override async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        if (IsBusy)
            return;
        IsBusy = true;
        ClearMessages();
        try
        {
            var users = await _api.GetUsersAsync(
                string.IsNullOrWhiteSpace(Search) ? null : Search.Trim(),
                SelectedRole?.Value,
                cancellationToken);
            Items.Clear();
            foreach (var user in users)
                Items.Add(user);
            IsEmpty = Items.Count == 0;
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            IsEmpty = Items.Count == 0;
        }
        finally
        {
            IsBusy = false;
        }
    }

    [RelayCommand]
    private async Task SearchAsync() => await LoadAsync();

    [RelayCommand]
    private async Task CreateAsync()
    {
        if (!CanManage)
            return;
        var options = await LoadOptionsAsync();
        if (options is null)
            return;
        var (workshops, brigades) = options.Value;
        var ok = await _dialogs.ShowFormAsync("Новый пользователь",
            BuildFields(null, workshops, brigades),
            async values =>
            {
                var password = FormValues.Required(values, "password", "Пароль");
                if (password.Length < 8)
                    throw new FormatException("Пароль должен содержать не менее 8 символов");
                await _api.CreateUserAsync(new UserCreateInput
                {
                    Email = FormValues.Required(values, "email", "Email"),
                    Password = password,
                    FullName = FormValues.Required(values, "fullName", "ФИО"),
                    Position = FormValues.Text(values, "position"),
                    Phone = FormValues.Text(values, "phone"),
                    Role = FormValues.Required(values, "role", "Роль"),
                    WorkshopId = FormValues.Text(values, "workshopId"),
                    BrigadeId = FormValues.Text(values, "brigadeId"),
                    IsActive = FormValues.Flag(values, "isActive")
                });
                return null;
            }, "Создать");
        if (ok)
        {
            StatusMessage = "Пользователь создан";
            await LoadAsync();
        }
    }

    [RelayCommand]
    private async Task EditAsync(User? user)
    {
        if (!CanManage || user is null)
            return;
        var options = await LoadOptionsAsync();
        if (options is null)
            return;
        var (workshops, brigades) = options.Value;
        var ok = await _dialogs.ShowFormAsync($"Пользователь: {user.FullName}",
            BuildFields(user, workshops, brigades),
            async values =>
            {
                var password = FormValues.Text(values, "password");
                if (password is not null && password.Length < 8)
                    throw new FormatException("Пароль должен содержать не менее 8 символов");
                await _api.UpdateUserAsync(user.Id, new UserUpdateInput
                {
                    FullName = FormValues.Required(values, "fullName", "ФИО"),
                    Position = FormValues.Text(values, "position"),
                    Phone = FormValues.Text(values, "phone"),
                    Role = FormValues.Required(values, "role", "Роль"),
                    WorkshopId = FormValues.Text(values, "workshopId"),
                    BrigadeId = FormValues.Text(values, "brigadeId"),
                    Password = password,
                    IsActive = FormValues.Flag(values, "isActive")
                });
                return null;
            }, "Сохранить");
        if (ok)
        {
            StatusMessage = "Пользователь сохранён";
            await LoadAsync();
        }
    }

    private async Task<(List<Workshop> Workshops, List<Brigade> Brigades)?> LoadOptionsAsync()
    {
        try
        {
            var workshopsTask = _api.GetWorkshopsAsync();
            var brigadesTask = _api.GetBrigadesAsync();
            await Task.WhenAll(workshopsTask, brigadesTask);
            return (await workshopsTask, await brigadesTask);
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
            return null;
        }
    }

    private static List<FormField> BuildFields(User? user, IReadOnlyList<Workshop> workshops, IReadOnlyList<Brigade> brigades)
    {
        var workshopOptions = new List<ChoiceOption> { new("", "— без цеха —") };
        workshopOptions.AddRange(workshops.Select(x => new ChoiceOption(x.Id, x.Display)));
        var brigadeOptions = new List<ChoiceOption> { new("", "— без бригады —") };
        brigadeOptions.AddRange(brigades.Select(x => new ChoiceOption(x.Id, $"{x.Code} · {x.Name}")));
        var roles = new List<ChoiceOption>
        {
            new("admin", "Администратор"),
            new("manager", "Руководитель"),
            new("engineer", "Инженер"),
            new("master", "Мастер цеха"),
            new("brigade_member", "Член бригады")
        };

        var fields = new List<FormField>();
        if (user is null)
            fields.Add(new() { Key = "email", Label = "Email", Required = true, Value = "", Placeholder = "user@example.ru" });
        fields.Add(new()
        {
            Key = "password", Label = user is null ? "Пароль" : "Новый пароль", Kind = FieldKind.Password,
            Required = user is null, Help = user is null ? "Не менее 8 символов" : "Пусто — не менять"
        });
        fields.Add(new() { Key = "fullName", Label = "ФИО", Required = true, Value = user?.FullName });
        fields.Add(new() { Key = "position", Label = "Должность", Value = user?.Position });
        fields.Add(new() { Key = "phone", Label = "Телефон", Value = user?.Phone });
        fields.Add(new() { Key = "role", Label = "Роль", Kind = FieldKind.Choice, Required = true, Options = roles, SelectedOption = roles.FirstOrDefault(x => x.Value == user?.Role) ?? roles[3] });
        fields.Add(new()
        {
            Key = "workshopId", Label = "Цех", Kind = FieldKind.Choice,
            Options = workshopOptions, SelectedOption = workshopOptions.FirstOrDefault(x => x.Value == user?.WorkshopId) ?? workshopOptions[0],
            Help = "Обязателен для мастера"
        });
        fields.Add(new()
        {
            Key = "brigadeId", Label = "Бригада", Kind = FieldKind.Choice,
            Options = brigadeOptions, SelectedOption = brigadeOptions.FirstOrDefault(x => x.Value == user?.BrigadeId) ?? brigadeOptions[0],
            Help = "Обязательна для члена бригады"
        });
        fields.Add(new() { Key = "isActive", Label = "Активен", Kind = FieldKind.Bool, BoolValue = user?.IsActive ?? true });
        return fields;
    }
}
