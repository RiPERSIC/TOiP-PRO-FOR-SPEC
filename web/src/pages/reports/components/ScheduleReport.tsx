import { Card, IconAlert, IconCalendar, IconCheck, IconChart, KpiCard } from '../../../components/ui';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ScheduleCompletionRow } from '../../../types';
import { formatNumber } from '../../../utils/format';
import { resolveColor, TOOLTIP_STYLE } from './chartUtils';
import { ReportTable } from './ReportTable';
import type { ReportColumn } from './ReportTable';
import type { ScheduleReport as ScheduleReportData } from './reportTypes';
import { workshopShortName } from './reportTypes';

function completionTone(pct: number): 'success' | 'warning' | 'danger' {
  if (pct >= 90) return 'success';
  if (pct >= 70) return 'warning';
  return 'danger';
}

export function ScheduleReport({ report }: { report: ScheduleReportData }) {
  const planned = report.rows.reduce((sum, row) => sum + row.planned, 0);
  const done = report.rows.reduce((sum, row) => sum + row.done, 0);
  const overdue = report.rows.reduce((sum, row) => sum + row.overdue, 0);
  const totalPct = planned > 0 ? (done / planned) * 100 : 0;

  const workshopData = report.byWorkshop.map((row) => ({
    name: workshopShortName(row.workshopId),
    planned: row.planned,
    done: row.done,
    pct: row.pct,
  }));

  const columns: ReportColumn<ScheduleCompletionRow>[] = [
    {
      key: 'type',
      header: 'Вид ТО',
      render: (row) => <strong>{report.typeNames[row.maintenanceTypeId] || row.maintenanceTypeId}</strong>,
    },
    {
      key: 'planned',
      header: 'План',
      width: 90,
      align: 'right',
      render: (row) => formatNumber(row.planned),
    },
    {
      key: 'done',
      header: 'Выполнено',
      width: 120,
      align: 'right',
      render: (row) => formatNumber(row.done),
    },
    {
      key: 'pct',
      header: 'Выполнение',
      width: 190,
      render: (row) => (
        <div className="page-reports__pct">
          <span className="page-reports__pct-track">
            <span
              className={
                'page-reports__pct-fill' + (row.pct < 70 ? ' is-danger' : row.pct < 90 ? ' is-warning' : '')
              }
              style={{ width: Math.min(100, row.pct) + '%' }}
            />
          </span>
          <span className="page-reports__pct-value">{formatNumber(row.pct, 1)}%</span>
        </div>
      ),
    },
    {
      key: 'overdue',
      header: 'Просрочено',
      width: 120,
      align: 'right',
      render: (row) =>
        row.overdue > 0 ? (
          <strong className="page-reports__danger">{formatNumber(row.overdue)}</strong>
        ) : (
          '—'
        ),
    },
  ];

  return (
    <>
      <div className="page-reports__kpis">
        <KpiCard
          title="Итоговый процент выполнения"
          value={formatNumber(totalPct, 1) + '%'}
          subtitle="план / факт за период"
          tone={completionTone(totalPct)}
          icon={<IconChart size={18} />}
        />
        <KpiCard
          title="Запланировано"
          value={formatNumber(planned)}
          subtitle="записей графика ТО"
          icon={<IconCalendar size={18} />}
        />
        <KpiCard
          title="Выполнено"
          value={formatNumber(done)}
          subtitle="записей графика ТО"
          tone="success"
          icon={<IconCheck size={18} />}
        />
        <KpiCard
          title="Просрочено"
          value={formatNumber(overdue)}
          subtitle="не выполнено в срок"
          tone={overdue > 0 ? 'danger' : 'default'}
          icon={<IconAlert size={18} />}
        />
      </div>

      <Card
        title="План и факт по видам ТО"
        subtitle="Выполнение графика по типам обслуживания"
        padded={false}
        className="page-reports__panel"
      >
        <ReportTable columns={columns} rows={report.rows} emptyText="Записей графика за период нет" />
      </Card>

      <Card
        title="Выполнение графика по цехам"
        subtitle="Сравнение плановых и фактических работ"
        className="page-reports__panel"
      >
        {workshopData.length === 0 ? (
          <div className="page-reports__chart-empty">Нет данных за период</div>
        ) : (
          <div className="page-reports__chart">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={workshopData} margin={{ top: 8, right: 18, bottom: 4, left: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={resolveColor('var(--border)')}
                />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12, fill: resolveColor('var(--text-muted)') }}
                  tickLine={false}
                  axisLine={{ stroke: resolveColor('var(--border)') }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: resolveColor('var(--text-muted)') }}
                  tickLine={false}
                  axisLine={{ stroke: resolveColor('var(--border)') }}
                  width={42}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value, name) => [formatNumber(Number(value)), String(name)]}
                />
                <Legend wrapperStyle={{ fontSize: 'var(--fs-sm)' }} />
                <Bar
                  dataKey="planned"
                  name="План"
                  fill={resolveColor('var(--border-strong)')}
                  radius={[4, 4, 0, 0]}
                  barSize={28}
                />
                <Bar
                  dataKey="done"
                  name="Выполнено"
                  fill={resolveColor('var(--success)')}
                  radius={[4, 4, 0, 0]}
                  barSize={28}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </>
  );
}
