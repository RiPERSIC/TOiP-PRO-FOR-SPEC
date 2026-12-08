using System.Collections.ObjectModel;
using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Toir.Prof.Desktop.Models;
using Toir.Prof.Desktop.Services;

namespace Toir.Prof.Desktop.ViewModels;

public sealed record KpiCard(string Title, string Value, string Hint, bool Alarm = false);

public sealed record DynamicsBar(DateOnly Date, int Created, int Completed, double CreatedHeight, double CompletedHeight, bool ShowLabel)
{
    public string Label => ShowLabel ? Date.ToString("dd.MM") : "";
    public string Tooltip => $"{Date:dd.MM.yyyy}: создано {Created}, выполнено {Completed}";
}

public sealed partial class DashboardViewModel : PageViewModel
{
    private readonly IApiClient _api;
    private readonly INavigationService _navigation;

    public DashboardViewModel(IApiClient api, INavigationService navigation)
    {
        _api = api;
        _navigation = navigation;
    }

    public override string Title => "Дашборд";

    public ObservableCollection<KpiCard> Kpis { get; } = [];
    public ObservableCollection<DynamicsBar> Dynamics { get; } = [];
    public ObservableCollection<Violation> Violations { get; } = [];
    public ObservableCollection<DowntimeTopItem> DowntimeTop { get; } = [];
    public ObservableCollection<WorkOrder> RecentOrders { get; } = [];

    [ObservableProperty]
    private bool hasViolations;

    [ObservableProperty]
    private bool hasDowntime;

    [ObservableProperty]
    private bool hasRecentOrders;

    public override async Task LoadAsync(CancellationToken cancellationToken = default)
    {
        if (IsBusy)
            return;
        IsBusy = true;
        ClearMessages();
        try
        {
            var dashboard = await _api.GetDashboardAsync(cancellationToken);
            var kpis = dashboard.Kpis;
            Kpis.Clear();
            Kpis.Add(new("Оборудование", kpis.EquipmentTotal.ToString(), "единиц в парке"));
            Kpis.Add(new("В ремонте", kpis.EquipmentInRepair.ToString(), "сейчас"));
            Kpis.Add(new("Активные заявки", kpis.ActiveWorkOrders.ToString(), "в работе и ожидании"));
            Kpis.Add(new("Просрочено", kpis.OverdueWorkOrders.ToString(), "требуют внимания", kpis.OverdueWorkOrders > 0));
            Kpis.Add(new("Выполнено за месяц", kpis.CompletedThisMonth.ToString(), $"доля {kpis.CompletionRatePct:0.#}%"));
            Kpis.Add(new("Простой за месяц", $"{kpis.DowntimeHoursMonth:0.#} ч", $"тренд {kpis.DowntimeTrendPct:+0.#;-0.#;0}%"));
            Kpis.Add(new("Среднее выполнение", $"{kpis.AvgCompletionDays:0.##} дн", $"тренд {kpis.AvgCompletionTrendDays:+0.##;-0.##;0} дн"));
            Kpis.Add(new("Выполнение графика", $"{kpis.ScheduleCompletionPct:0.#}%", $"план месяца: {kpis.ScheduleMonthPlan}"));

            var max = Math.Max(1, dashboard.Dynamics30d.Select(x => Math.Max(x.Created, x.Completed)).DefaultIfEmpty(0).Max());
            Dynamics.Clear();
            for (var i = 0; i < dashboard.Dynamics30d.Count; i++)
            {
                var point = dashboard.Dynamics30d[i];
                Dynamics.Add(new DynamicsBar(
                    point.Date,
                    point.Created,
                    point.Completed,
                    Scale(point.Created, max),
                    Scale(point.Completed, max),
                    i % 5 == 0 || i == dashboard.Dynamics30d.Count - 1));
            }

            Replace(Violations, dashboard.Violations);
            Replace(DowntimeTop, dashboard.DowntimeTop);
            Replace(RecentOrders, dashboard.RecentWorkOrders);
            HasViolations = Violations.Count > 0;
            HasDowntime = DowntimeTop.Count > 0;
            HasRecentOrders = RecentOrders.Count > 0;
        }
        catch (ApiException ex)
        {
            ErrorMessage = ex.UserMessage;
        }
        finally
        {
            IsBusy = false;
        }
    }

    [RelayCommand]
    private void OpenViolation(Violation? violation)
    {
        var (route, id) = LinkRouter.Parse(violation?.Link);
        _navigation.Navigate(route, id);
    }

    [RelayCommand]
    private void OpenOrder(WorkOrder? order)
    {
        if (order is not null)
            _navigation.Navigate("work-order", order.Id);
    }

    [RelayCommand]
    private void OpenSchedule() => _navigation.Navigate("schedule");

    [RelayCommand]
    private void OpenOrders() => _navigation.Navigate("work-orders");

    private static double Scale(int value, int max) => value <= 0 ? 2 : Math.Max(3, Math.Round(value / (double)max * 104, 1));

    private static void Replace<T>(ObservableCollection<T> target, IEnumerable<T> values)
    {
        target.Clear();
        foreach (var value in values)
            target.Add(value);
    }
}
