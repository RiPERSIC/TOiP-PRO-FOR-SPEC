import { Card, IconClock, IconCpu, IconWrench, KpiCard } from '../../../components/ui';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DowntimeRow } from '../../../types';
import { capDowntimeDynamics } from '../../../utils/analytics';
import { formatDate, formatHours, formatNumber } from '../../../utils/format';
import { resolveColor, TOOLTIP_STYLE } from './chartUtils';
import { ReportTable } from './ReportTable';
import type { ReportColumn } from './ReportTable';
import type { DowntimeReport as DowntimeReportData } from './reportTypes';
import { workshopShortName } from './reportTypes';

export function DowntimeReport({ report }: { report: DowntimeReportData }) {
  const dynamics = capDowntimeDynamics(report.dynamics);
  const totalHours = dynamics.reduce((sum, point) => sum + point.hours, 0);
  const averageHours = dynamics.length > 0 ? totalHours / dynamics.length : 0;
  const equipmentCount = new Set(report.top.map((row) => row.equipmentId)).size;

  const columns: ReportColumn<DowntimeRow>[] = [
    {
      key: 'equipment',
      header: 'Оборудование',
      render: (row) => <span className="mono">{row.equipmentId}</span>,
    },
    {
      key: 'workshop',
      header: 'Цех',
      width: 150,
      render: (row) => workshopShortName(row.workshopId),
    },
    {
      key: 'hours',
      header: 'Часы простоя',
      width: 120,
      align: 'right',
      render: (row) => <strong>{formatHours(row.hours)}</strong>,
    },
    {
      key: 'pct',
      header: 'Доля',
      width: 160,
      render: (row) => (
        <div className="page-reports__pct">
          <span className="page-reports__pct-track">
            <span className="page-reports__pct-fill is-warning" style={{ width: row.pct + '%' }} />
          </span>
          <span className="page-reports__pct-value">{formatNumber(row.pct, 1)}%</span>
        </div>
      ),
    },
    {
      key: 'reason',
      header: 'Причина',
      render: (row) => row.reason || '—',
    },
  ];

  return (
    <>
      <div className="page-reports__kpis page-reports__kpis--3">
        <KpiCard
          title="Итого простоев"
          value={formatHours(totalHours)}
          subtitle="суммарно за период"
          tone="warning"
          icon={<IconClock size={18} />}
        />
        <KpiCard
          title="Единиц оборудования"
          value={formatNumber(equipmentCount)}
          subtitle="в топ-10 по простоям"
          icon={<IconCpu size={18} />}
        />
        <KpiCard
          title="Среднесуточно"
          value={formatHours(averageHours)}
          subtitle="простой в день"
          icon={<IconWrench size={18} />}
        />
      </div>

      <Card
        title="Динамика простоев"
        subtitle="Суммарные часы простоя по дням периода"
        className="page-reports__panel"
      >
        {dynamics.length === 0 ? (
          <div className="page-reports__chart-empty">Нет данных за период</div>
        ) : (
          <div className="page-reports__chart">
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={dynamics} margin={{ top: 8, right: 18, bottom: 4, left: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={resolveColor('var(--border)')}
                />
                <XAxis
                  dataKey="date"
                  tickFormatter={(value) => formatDate(String(value)).slice(0, 5)}
                  minTickGap={26}
                  interval="preserveStartEnd"
                  tick={{ fontSize: 11, fill: resolveColor('var(--text-muted)') }}
                  tickLine={false}
                  axisLine={{ stroke: resolveColor('var(--border)') }}
                />
                <YAxis
                  tickFormatter={(value) => formatNumber(Number(value))}
                  tick={{ fontSize: 11, fill: resolveColor('var(--text-muted)') }}
                  tickLine={false}
                  axisLine={{ stroke: resolveColor('var(--border)') }}
                  width={42}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  labelFormatter={(label) => formatDate(String(label))}
                  formatter={(value) => [formatHours(Number(value)), 'Простой']}
                />
                <Line
                  type="monotone"
                  dataKey="hours"
                  name="Простой"
                  stroke={resolveColor('var(--warning)')}
                  strokeWidth={2.4}
                  dot={false}
                  activeDot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card
        title="Топ-10 оборудования по простоям"
        subtitle="Наибольшие потери рабочего времени"
        padded={false}
        className="page-reports__panel"
      >
        <ReportTable columns={columns} rows={report.top} emptyText="Простоев за период нет" />
      </Card>
    </>
  );
}
