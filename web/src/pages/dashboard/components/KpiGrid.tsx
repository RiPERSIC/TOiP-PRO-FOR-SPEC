import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KpiCard } from '../../../components/ui';
import { formatDuration, formatNumber } from '../../../utils/format';
import type { DashboardKpis } from '../../../types';

export interface KpiGridProps {
  kpis: DashboardKpis;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function easeOutCubic(value: number): number {
  return 1 - Math.pow(1 - value, 3);
}

interface KpiNumberProps {
  value: number;
  digits?: number;
  suffix?: string;
}

/** Показатель с коротким набором числа при появлении сводки. */
function KpiNumber({ value, digits = 0, suffix }: KpiNumberProps) {
  const [display, setDisplay] = useState(() => (prefersReducedMotion() ? value : 0));
  const displayRef = useRef(display);

  useEffect(() => {
    const from = displayRef.current;
    if (prefersReducedMotion() || Math.abs(value - from) < 0.0001) {
      displayRef.current = value;
      setDisplay(value);
      return;
    }

    let frame = 0;
    const started = performance.now();
    const duration = 620;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / duration);
      const current = from + (value - from) * easeOutCubic(progress);
      displayRef.current = current;
      setDisplay(current);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        displayRef.current = value;
        setDisplay(value);
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return (
    <>
      {formatNumber(display, digits)}
      {suffix ? <span className="dash-kpi-suffix">{suffix}</span> : null}
    </>
  );
}

/** Шесть ключевых показателей: кликабельные — в первом ряду, справочные — во втором. */
export function KpiGrid({ kpis }: KpiGridProps) {
  const navigate = useNavigate();
  const downtimeTrend = kpis.downtimeTrendPct;
  const durationTrend = kpis.avgCompletionTrendDays;
  const downtimeSign = downtimeTrend > 0 ? '+' : '';
  const durationText =
    durationTrend < 0
      ? 'быстрее на ' + formatDuration(Math.abs(durationTrend))
      : durationTrend > 0
        ? 'медленнее на ' + formatDuration(durationTrend)
        : 'как в прошлом месяце';

  const scheduleTone = kpis.scheduleCompletionPct >= 90 ? 'success' : 'warning';

  return (
    <section className="dash-kpi-panel" aria-label="Сводка смены">
      <header className="dash-kpi-panel__head">
        <span className="dash-kpi-panel__caption">Оперативная сводка</span>
      </header>

      <div className="dash-kpis">
        <KpiCard
          className="dash-kpi--lead"
          title="Активные заявки"
          value={<KpiNumber value={kpis.activeWorkOrders} />}
          subtitle={formatNumber(kpis.overdueWorkOrders) + ' просрочено'}
          tone={kpis.overdueWorkOrders > 0 ? 'danger' : 'success'}
          onClick={() => navigate('/work-orders')}
        />

        <KpiCard
          className="dash-kpi--lead"
          title="Всего оборудования"
          value={<KpiNumber value={kpis.equipmentTotal} />}
          subtitle={formatNumber(kpis.equipmentInRepair) + ' в ремонте'}
          tone="default"
          onClick={() => navigate('/equipment')}
        />

        <KpiCard
          className="dash-kpi--lead"
          title="Выполнение графика ТО"
          value={<KpiNumber value={kpis.scheduleCompletionPct} digits={1} suffix="%" />}
          subtitle={'план на месяц: ' + formatNumber(kpis.scheduleMonthPlan) + ' ТО'}
          tone={scheduleTone}
          onClick={() => navigate('/schedule')}
        />

        <KpiCard
          className="dash-kpi--support"
          title="Простои, часы"
          value={<KpiNumber value={kpis.downtimeHoursMonth} digits={1} suffix="ч" />}
          subtitle={downtimeSign + formatNumber(downtimeTrend, 1) + ' % к прошлому месяцу'}
          trend={downtimeTrend > 0 ? 'up' : downtimeTrend < 0 ? 'down' : 'flat'}
          tone={downtimeTrend > 0 ? 'danger' : downtimeTrend < 0 ? 'success' : 'default'}
        />

        <KpiCard
          className="dash-kpi--support"
          title="Заявок выполнено"
          value={<KpiNumber value={kpis.completedThisMonth} suffix="за мес." />}
          subtitle={'выполнение ' + formatNumber(kpis.completionRatePct, 1) + ' %'}
          tone="success"
        />

        <KpiCard
          className="dash-kpi--support"
          title="Среднее время выполнения"
          value={<KpiNumber value={kpis.avgCompletionDays} digits={1} suffix="дн." />}
          subtitle={durationText}
          trend={durationTrend > 0 ? 'up' : durationTrend < 0 ? 'down' : 'flat'}
          tone={durationTrend > 0 ? 'warning' : durationTrend < 0 ? 'success' : 'default'}
        />
      </div>
    </section>
  );
}
