import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Modal,
  PriorityBadge,
  StatusBadge,
} from '../../../components/ui';
import type { Column } from '../../../components/ui';
import { IconEye } from '../../../components/ui/icons';
import { useApiQuery } from '../../../hooks/useApiQuery';
import type {
  Brigade,
  BrigadeEfficiencyRow,
  Equipment,
  Paginated,
  WorkOrder,
} from '../../../types';
import { chartToPng, exportToCsv, printBlock } from '../../../utils/export';
import type { ExportColumn } from '../../../utils/export';
import { formatDate, formatDuration, formatNumber } from '../../../utils/format';
import { BlockSkeleton } from './BlockSkeleton';
import { ExportMenu } from './ExportMenu';
import { ChartTooltip, resolveToken } from './chartKit';
import { exportSuffix, workshopShortName } from './types';
import { useBlockQuery } from './useBlockQuery';
import type { QueryParams } from '../../../api/client';

export interface BrigadesBlockProps {
  query: QueryParams;
  refreshToken: number;
  periodLabel: string;
  brigadeMap: Map<string, Brigade>;
  equipmentMap: Map<string, Equipment>;
}

interface BrigadeOrderRow extends WorkOrder {
  equipmentName?: string;
  equipmentModel?: string;
}

function Stars({ rating }: { rating: number }) {
  const filled = Math.round(rating);
  const label = 'Рейтинг ' + formatNumber(rating, 1) + ' из 5';
  return (
    <span className="an-stars" title={label} aria-label={label}>
      {[0, 1, 2, 3, 4].map((index) => (
        <span
          key={index}
          className={'an-stars__star' + (index < filled ? ' is-on' : '')}
          aria-hidden="true"
        >
          ★
        </span>
      ))}
      <span className="an-stars__value">{formatNumber(rating, 1)}</span>
    </span>
  );
}

/** Блок 5: рейтинг бригад, сравнение и история заявок. */
export function BrigadesBlock({
  query,
  refreshToken,
  periodLabel,
  brigadeMap,
  equipmentMap,
}: BrigadesBlockProps) {
  const navigate = useNavigate();
  const blockRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<BrigadeEfficiencyRow | null>(null);

  const brigadesQuery = useBlockQuery<BrigadeEfficiencyRow[]>(
    '/analytics/brigades',
    query,
    refreshToken,
  );
  const ordersQuery = useApiQuery<Paginated<BrigadeOrderRow>>(
    selected ? '/work-orders' : null,
    { query: { brigadeId: selected?.brigadeId, pageSize: 100 } },
  );

  const rows = (brigadesQuery.data ?? [])
    .slice()
    .sort((left, right) => right.rating - left.rating || right.completed - left.completed);
  const totalCompleted = rows.reduce((sum, row) => sum + row.completed, 0);
  const chartData = rows.map((row) => ({
    ...row,
    label: brigadeMap.get(row.brigadeId)?.code ?? row.brigadeId,
  }));

  const barColor = resolveToken('--primary');
  const lineColor = resolveToken('--warning');

  const columns: Column<BrigadeEfficiencyRow>[] = [
    {
      key: 'brigade',
      header: 'Бригада',
      width: '26%',
      sortValue: (row) => brigadeMap.get(row.brigadeId)?.code ?? row.brigadeId,
      render: (row) => {
        const brigade = brigadeMap.get(row.brigadeId);
        return (
          <span className="an-cell-name">
            <span className="an-cell-name__main">{brigade?.code ?? row.brigadeId}</span>
            <span className="an-cell-name__sub">{brigade?.specialization ?? '—'}</span>
          </span>
        );
      },
    },
    {
      key: 'workshop',
      header: 'Цех',
      width: 92,
      sortValue: (row) => row.workshopId,
      render: (row) => workshopShortName(row.workshopId),
    },
    {
      key: 'completed',
      header: 'Выполнено',
      width: 110,
      align: 'right',
      sortValue: (row) => row.completed,
      render: (row) => formatNumber(row.completed),
    },
    {
      key: 'avgDays',
      header: 'Ср. время',
      width: 110,
      align: 'right',
      sortValue: (row) => row.avgDays,
      render: (row) => formatDuration(row.avgDays),
    },
    {
      key: 'load',
      header: 'Загруженность',
      width: 160,
      sortValue: (row) => row.loadPct,
      render: (row) => (
        <span className="an-pct">
          <span className="an-progress">
            <span
              className="an-progress__fill"
              style={{ width: Math.min(100, Math.max(0, row.loadPct)) + '%' }}
            />
          </span>
          <span className="an-pct__value">{formatNumber(row.loadPct)}%</span>
        </span>
      ),
    },
    {
      key: 'overdue',
      header: 'Просрочено',
      width: 110,
      align: 'right',
      sortValue: (row) => row.overdue,
      render: (row) => (
        <span className={row.overdue > 0 ? 'an-danger' : 'an-muted'}>
          {formatNumber(row.overdue)}
        </span>
      ),
    },
    {
      key: 'rating',
      header: 'Рейтинг',
      width: 150,
      sortValue: (row) => row.rating,
      render: (row) => <Stars rating={row.rating} />,
    },
    {
      key: 'actions',
      header: '',
      width: 100,
      align: 'right',
      render: (row) => (
        <Button
          variant="ghost"
          size="sm"
          icon={<IconEye size={15} />}
          onClick={() => setSelected(row)}
        >
          Заявки
        </Button>
      ),
    },
  ];

  const orderColumns: Column<BrigadeOrderRow>[] = [
    {
      key: 'number',
      header: '№ заявки',
      width: 130,
      render: (row) => <span className="mono an-link">{row.number}</span>,
      sortValue: (row) => row.number,
    },
    {
      key: 'equipment',
      header: 'Оборудование',
      render: (row) => {
        const equipment = equipmentMap.get(row.equipmentId);
        return (
          <span className="an-cell-name">
            <span className="an-cell-name__main">
              {row.equipmentName || equipment?.name || row.equipmentId}
            </span>
            <span className="an-cell-name__sub">
              {row.equipmentModel || equipment?.model || ''}
            </span>
          </span>
        );
      },
      searchValue: (row) => {
        const equipment = equipmentMap.get(row.equipmentId);
        return (row.equipmentName ?? '') + ' ' + (equipment?.name ?? '') + ' ' + row.number;
      },
    },
    {
      key: 'status',
      header: 'Статус',
      width: 130,
      render: (row) => <StatusBadge status={row.status} kind="work_order" />,
    },
    {
      key: 'priority',
      header: 'Приоритет',
      width: 118,
      render: (row) => <PriorityBadge priority={row.priority} />,
    },
    {
      key: 'createdAt',
      header: 'Создана',
      width: 112,
      align: 'right',
      render: (row) => formatDate(row.createdAt),
      sortValue: (row) => row.createdAt,
    },
    {
      key: 'actualEnd',
      header: 'Завершена',
      width: 112,
      align: 'right',
      render: (row) => (row.actualEnd ? formatDate(row.actualEnd) : '—'),
      sortValue: (row) => row.actualEnd ?? '',
    },
  ];

  const handleCsv = () => {
    const columnsCsv: ExportColumn<BrigadeEfficiencyRow>[] = [
      {
        key: 'brigadeId',
        header: 'Бригада',
        value: (row) => brigadeMap.get(row.brigadeId)?.code ?? row.brigadeId,
      },
      {
        key: 'workshopId',
        header: 'Цех',
        value: (row) => workshopShortName(row.workshopId),
      },
      { key: 'completed', header: 'Выполнено' },
      { key: 'avgDays', header: 'Среднее время, дн.' },
      { key: 'loadPct', header: 'Загруженность, %' },
      { key: 'overdue', header: 'Просрочено' },
      { key: 'rating', header: 'Рейтинг' },
    ];
    exportToCsv('analytics-brigades-' + exportSuffix(query), columnsCsv, rows);
  };

  const handlePng = () =>
    chartToPng(chartRef.current, 'analytics-brigades-' + exportSuffix(query) + '.png');
  const handlePdf = () => printBlock(blockRef.current, 'Эффективность бригад · ' + periodLabel);

  const selectedBrigade = selected ? brigadeMap.get(selected.brigadeId) : undefined;
  const orders = ordersQuery.data?.items ?? [];

  return (
    <div className="an-block" ref={blockRef}>
      <Card
        title="Эффективность бригад"
        subtitle="Рейтинг по выполненным заявкам, скорости работ и загруженности"
        actions={
          <div className="an-block__actions">
            <span className="an-count">{formatNumber(totalCompleted)} выполнено</span>
            <ExportMenu onPng={handlePng} onCsv={handleCsv} onPdf={handlePdf} />
          </div>
        }
      >
        {brigadesQuery.error ? (
          <ErrorState message={brigadesQuery.error} onRetry={brigadesQuery.refresh} />
        ) : brigadesQuery.loading && !brigadesQuery.data ? (
          <BlockSkeleton rows={4} chartHeight={null} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="Нет данных по бригадам"
            description="Измените период или цеха — рейтинг обновится."
          />
        ) : (
          <div className="an-brigades">
            <div className="an-chart an-chart--sm" ref={chartRef}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} />
                  <YAxis
                    yAxisId="left"
                    width={38}
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    width={44}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(value) => formatNumber(Number(value), 1)}
                  />
                  <Tooltip
                    cursor={{ fill: 'var(--surface-3)' }}
                    content={
                      <ChartTooltip
                        labelFormatter={(label) => String(label)}
                        valueFormatter={(value, name) =>
                          name === 'Ср. время' ? formatDuration(value) : formatNumber(value)
                        }
                      />
                    }
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="completed"
                    name="Выполнено"
                    fill={barColor}
                    radius={[4, 4, 0, 0]}
                    barSize={30}
                    animationDuration={500}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="avgDays"
                    name="Ср. время"
                    stroke={lineColor}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    animationDuration={500}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="an-block__table-head">
              <div>
                <h4 className="an-block__table-title">Рейтинг бригад</h4>
                <span className="an-block__table-subtitle">
                  Сортировка по рейтингу · нажмите на строку, чтобы открыть заявки бригады
                </span>
              </div>
            </div>

            <DataTable
              columns={columns}
              rows={rows}
              loading={brigadesQuery.loading}
              rowKey={(row) => row.brigadeId}
              emptyText="Нет данных по бригадам"
              onRowClick={(row) => setSelected(row)}
              initialPageSize={10}
              pageSizeOptions={[10]}
            />
          </div>
        )}
      </Card>

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={
          'Бригада · ' + (selectedBrigade?.code ?? selected?.brigadeId ?? '')
        }
        size="xl"
        footer={
          <Button variant="secondary" onClick={() => setSelected(null)}>
            Закрыть
          </Button>
        }
      >
        {selected ? (
          <>
            <div className="an-modal-summary">
              <div className="an-modal-summary__item">
                <span className="an-modal-summary__label">Бригада</span>
                <span className="an-modal-summary__value an-modal-summary__value--text">
                  {selectedBrigade?.name ?? selected.brigadeId}
                </span>
              </div>
              <div className="an-modal-summary__item">
                <span className="an-modal-summary__label">Цех</span>
                <span className="an-modal-summary__value an-modal-summary__value--text">
                  {workshopShortName(selected.workshopId)}
                </span>
              </div>
              <div className="an-modal-summary__item">
                <span className="an-modal-summary__label">Выполнено</span>
                <span className="an-modal-summary__value">{formatNumber(selected.completed)}</span>
              </div>
              <div className="an-modal-summary__item">
                <span className="an-modal-summary__label">Рейтинг</span>
                <span className="an-modal-summary__value">
                  <Stars rating={selected.rating} />
                </span>
              </div>
            </div>

            <div className="an-block__table-head">
              <div>
                <h4 className="an-block__table-title">Заявки бригады</h4>
                <span className="an-block__table-subtitle">
                  История заявок за всё время · нажмите на строку для перехода
                </span>
              </div>
            </div>

            {ordersQuery.error ? (
              <ErrorState message={ordersQuery.error} onRetry={ordersQuery.refresh} />
            ) : (
              <DataTable
                columns={orderColumns}
                rows={orders}
                loading={ordersQuery.loading}
                rowKey={(row) => row.id}
                emptyText="У бригады нет заявок"
                searchable
                searchPlaceholder="Поиск по номеру или оборудованию"
                onRowClick={(row) => {
                  setSelected(null);
                  navigate('/work-orders/' + row.id);
                }}
                initialPageSize={10}
                pageSizeOptions={[10, 25, 50]}
                footer={
                  <span className="an-modal-total">
                    Всего заявок: {formatNumber(ordersQuery.data?.total ?? orders.length)}
                  </span>
                }
              />
            )}
          </>
        ) : null}
      </Modal>
    </div>
  );
}
