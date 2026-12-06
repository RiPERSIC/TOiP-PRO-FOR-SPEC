import { Card, IconChart, IconClipboard, IconPackage, KpiCard } from '../../../components/ui';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { MaterialUsageRow } from '../../../types';
import { formatMoney, formatNumber } from '../../../utils/format';
import { resolveColor, shortLabel, TOOLTIP_STYLE } from './chartUtils';
import { ReportTable } from './ReportTable';
import type { ReportColumn } from './ReportTable';
import type { MaterialsReport as MaterialsReportData } from './reportTypes';

export function MaterialReport({ report }: { report: MaterialsReportData }) {
  const totalCost = report.rows.reduce((sum, row) => sum + row.cost, 0);
  const orderNumbers = new Set<string>();
  report.rows.forEach((row) => row.workOrderNumbers.forEach((number) => orderNumbers.add(number)));

  const chartData = report.rows.slice(0, 10).map((row) => ({
    name: shortLabel(row.name, 24),
    cost: row.cost,
  }));

  const columns: ReportColumn<MaterialUsageRow>[] = [
    {
      key: 'name',
      header: 'Материал',
      render: (row) => (
        <span className="page-reports__cell-stack">
          <strong>{row.name}</strong>
          <span className="mono">{row.materialId}</span>
        </span>
      ),
    },
    {
      key: 'quantity',
      header: 'Количество',
      width: 120,
      align: 'right',
      render: (row) => formatNumber(row.quantity, 2),
    },
    {
      key: 'unit',
      header: 'Ед.',
      width: 64,
      align: 'center',
      render: (row) => row.unit || '—',
    },
    {
      key: 'cost',
      header: 'Сумма',
      width: 135,
      align: 'right',
      render: (row) => <strong>{formatMoney(row.cost)}</strong>,
    },
    {
      key: 'orders',
      header: 'Заявки',
      width: 190,
      render: (row) => {
        const numbers = row.workOrderNumbers;
        if (numbers.length === 0) return '—';
        const preview = numbers.slice(0, 2).join(', ');
        return (
          <span className="page-reports__orders-cell" title={numbers.join(', ')}>
            {preview}
            {numbers.length > 2 ? ' +' + (numbers.length - 2) : ''}
          </span>
        );
      },
    },
  ];

  return (
    <>
      <div className="page-reports__kpis page-reports__kpis--3">
        <KpiCard
          title="Итого стоимость"
          value={formatMoney(totalCost)}
          subtitle="списанных материалов"
          icon={<IconPackage size={18} />}
        />
        <KpiCard
          title="Позиций материалов"
          value={formatNumber(report.rows.length)}
          subtitle="в расходе за период"
          icon={<IconChart size={18} />}
        />
        <KpiCard
          title="Заявок с расходом"
          value={formatNumber(orderNumbers.size)}
          subtitle="уникальных заявок"
          icon={<IconClipboard size={18} />}
        />
      </div>

      <Card
        title="Топ-10 материалов по стоимости"
        subtitle="Наибольшие затраты за период"
        className="page-reports__panel"
      >
        {chartData.length === 0 ? (
          <div className="page-reports__chart-empty">Нет данных за период</div>
        ) : (
          <div className="page-reports__chart">
            <ResponsiveContainer width="100%" height={300}>
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 4, right: 28, bottom: 4, left: 8 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  horizontal={false}
                  stroke={resolveColor('var(--border)')}
                />
                <XAxis
                  type="number"
                  tickFormatter={(value) => formatNumber(Number(value))}
                  tick={{ fontSize: 11, fill: resolveColor('var(--text-muted)') }}
                  tickLine={false}
                  axisLine={{ stroke: resolveColor('var(--border)') }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={178}
                  tick={{ fontSize: 11, fill: resolveColor('var(--text-muted)') }}
                  tickLine={false}
                  axisLine={{ stroke: resolveColor('var(--border)') }}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value) => [formatMoney(Number(value)), 'Стоимость']}
                />
                <Bar
                  dataKey="cost"
                  name="Стоимость"
                  fill={resolveColor('var(--primary)')}
                  radius={[0, 4, 4, 0]}
                  barSize={14}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card
        title="Расход материалов"
        subtitle="Списания по заявкам за период"
        padded={false}
        className="page-reports__panel"
      >
        <ReportTable columns={columns} rows={report.rows} emptyText="Расхода материалов за период нет" />
      </Card>
    </>
  );
}
