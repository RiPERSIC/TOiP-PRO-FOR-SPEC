import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Card, EmptyState, ErrorState, Skeleton, StatusBadge } from '../../../components/ui';
import { WORK_ORDER_STATUS_LABELS } from '../../../types';
import type { RequestsByStatusRow, SliceItem } from '../../../types';
import { chartToPng, exportToCsv, printBlock } from '../../../utils/export';
import type { ExportColumn } from '../../../utils/export';
import { formatDuration, formatNumber, pluralRu } from '../../../utils/format';
import { normalizeSlices } from '../../../utils/analytics';
import { workOrderStatusColor } from '../../../utils/status';
import { BlockSkeleton } from './BlockSkeleton';
import { ExportMenu } from './ExportMenu';
import { ChartLegend, ChartTooltip, resolveColor, resolveToken } from './chartKit';
import type { LegendItem } from './chartKit';
import { PRIORITY_SLICE_COLORS, TYPE_SLICE_COLORS, exportSuffix } from './types';
import { useBlockQuery } from './useBlockQuery';
import type { QueryParams } from '../../../api/client';

export interface RequestsSummaryProps {
  query: QueryParams;
  refreshToken: number;
  periodLabel: string;
}

interface DonutProps {
  title: string;
  slices: SliceItem[];
  colors: Record<string, string>;
  loading: boolean;
}

function SliceDonut({ title, slices, colors, loading }: DonutProps) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const data = slices.filter((slice) => slice.value > 0);
  const surface = resolveToken('--surface');
  const legend: LegendItem[] = slices.map((slice) => ({
    label: slice.label,
    color: resolveColor(colors[slice.label] ?? 'var(--text-muted)'),
    value:
      formatNumber(slice.value) +
      (total > 0 ? ' · ' + formatNumber((slice.value / total) * 100) + '%' : ''),
  }));

  return (
    <div className="an-donut">
      <div className="an-donut__title">{title}</div>
      {loading && total === 0 ? (
        <Skeleton h={190} />
      ) : total === 0 ? (
        <EmptyState title="Нет данных" description="За выбранный период заявок нет." />
      ) : (
        <>
          <div className="an-donut__chart">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="label"
                  innerRadius="58%"
                  outerRadius="84%"
                  paddingAngle={2}
                  stroke={surface}
                  strokeWidth={2}
                  isAnimationActive={false}
                >
                  {data.map((slice) => (
                    <Cell
                      key={slice.label}
                      fill={resolveColor(colors[slice.label] ?? 'var(--text-muted)')}
                    />
                  ))}
                </Pie>
                <Tooltip
                  content={
                    <ChartTooltip valueFormatter={(value) => formatNumber(value) + ' заявок'} />
                  }
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ChartLegend items={legend} className="an-legend--grid" />
        </>
      )}
    </div>
  );
}

/** Блок 1: сводка по статусам, типам и приоритетам заявок. */
export function RequestsSummary({ query, refreshToken, periodLabel }: RequestsSummaryProps) {
  const navigate = useNavigate();
  const blockRef = useRef<HTMLDivElement>(null);
  const chartsRef = useRef<HTMLDivElement>(null);

  const statusQuery = useBlockQuery<RequestsByStatusRow[]>(
    '/analytics/requests-by-status',
    query,
    refreshToken,
  );
  const typeQuery = useBlockQuery<SliceItem[]>(
    '/analytics/requests-slices',
    { ...query, group: 'type' },
    refreshToken,
  );
  const priorityQuery = useBlockQuery<SliceItem[]>(
    '/analytics/requests-slices',
    { ...query, group: 'priority' },
    refreshToken,
  );

  const rows = statusQuery.data ?? [];
  const typeSlices = normalizeSlices(typeQuery.data ?? []);
  const prioritySlices = normalizeSlices(priorityQuery.data ?? []);
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const weightedAvg =
    total > 0 ? rows.reduce((sum, row) => sum + row.avgDays * row.count, 0) / total : 0;
  const loading = statusQuery.loading || typeQuery.loading || priorityQuery.loading;
  const error = statusQuery.error ?? typeQuery.error ?? priorityQuery.error;

  const retry = () => {
    statusQuery.refresh();
    typeQuery.refresh();
    priorityQuery.refresh();
  };

  const openStatus = (status: RequestsByStatusRow['status']) => {
    navigate('/work-orders?status=' + status);
  };

  const handleCsv = () => {
    const columns: ExportColumn<RequestsByStatusRow>[] = [
      { key: 'status', header: 'Статус', value: (row) => WORK_ORDER_STATUS_LABELS[row.status] },
      { key: 'count', header: 'Количество' },
      { key: 'pct', header: 'Доля, %' },
      { key: 'avgDays', header: 'Среднее время, дн.' },
    ];
    exportToCsv('analytics-requests-' + exportSuffix(query), columns, rows);
  };

  const handlePng = () =>
    chartToPng(chartsRef.current, 'analytics-requests-' + exportSuffix(query) + '.png');

  const handlePdf = () => printBlock(blockRef.current, 'Сводка по заявкам · ' + periodLabel);

  return (
    <div className="an-block" ref={blockRef}>
      <Card
        title="Сводка по заявкам"
        subtitle="Распределение по статусам, типам и приоритетам за выбранный период"
        actions={
          <div className="an-block__actions">
            <span className="an-count">
              {formatNumber(total)} {pluralRu(total, 'заявка', 'заявки', 'заявок')}
            </span>
            <ExportMenu onPng={handlePng} onCsv={handleCsv} onPdf={handlePdf} />
          </div>
        }
      >
        {error ? (
          <ErrorState message={error} onRetry={retry} />
        ) : loading && !statusQuery.data ? (
          <BlockSkeleton donuts rows={4} />
        ) : (
          <div className="an-summary">
            {total === 0 ? (
              <EmptyState
                title="Заявок за период нет"
                description="Измените период или фильтры — сводка обновится автоматически."
              />
            ) : (
              <div className="an-table-scroll">
                <table className="an-table an-status-table">
                  <thead>
                    <tr>
                      <th scope="col">Статус</th>
                      <th scope="col" className="num">
                        Кол-во
                      </th>
                      <th scope="col">Доля</th>
                      <th scope="col" className="num">
                        Ср. время
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr
                        key={row.status}
                        className="is-clickable"
                        tabIndex={0}
                        role="link"
                        aria-label={
                          'Открыть заявки со статусом «' + WORK_ORDER_STATUS_LABELS[row.status] + '»'
                        }
                        onClick={() => openStatus(row.status)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            openStatus(row.status);
                          }
                        }}
                      >
                        <td>
                          <StatusBadge status={row.status} kind="work_order" />
                        </td>
                        <td className="num">{formatNumber(row.count)}</td>
                        <td>
                          <div className="an-pct">
                            <span className="an-progress">
                              <span
                                className="an-progress__fill"
                                style={{
                                  width:
                                    Math.max(row.count > 0 ? 2 : 0, Math.min(100, row.pct)) + '%',
                                  background: workOrderStatusColor(row.status),
                                }}
                              />
                            </span>
                            <span className="an-pct__value">{formatNumber(row.pct, 1)}%</span>
                          </div>
                        </td>
                        <td className="num">{row.count > 0 ? formatDuration(row.avgDays) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td>Итого</td>
                      <td className="num">{formatNumber(total)}</td>
                      <td>
                        <div className="an-pct">
                          <span className="an-progress">
                            <span className="an-progress__fill" style={{ width: '100%' }} />
                          </span>
                          <span className="an-pct__value">100%</span>
                        </div>
                      </td>
                      <td className="num">{formatDuration(weightedAvg)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            <div className="an-donuts" ref={chartsRef}>
              <SliceDonut
                title="По типам заявок"
                slices={typeSlices}
                colors={TYPE_SLICE_COLORS}
                loading={typeQuery.loading}
              />
              <SliceDonut
                title="По приоритетам"
                slices={prioritySlices}
                colors={PRIORITY_SLICE_COLORS}
                loading={priorityQuery.loading}
              />
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
