import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Modal,
} from '../../../components/ui';
import type { Column } from '../../../components/ui';
import { IconEye } from '../../../components/ui/icons';
import { useApiQuery } from '../../../hooks/useApiQuery';
import type {
  DowntimeDetailRow,
  DowntimeDynamicsPoint,
  DowntimeRow,
  Equipment,
} from '../../../types';
import { chartToPng, exportToCsv, printBlock } from '../../../utils/export';
import type { ExportColumn } from '../../../utils/export';
import { capDowntimeDynamics } from '../../../utils/analytics';
import { formatDate, formatHours, formatNumber } from '../../../utils/format';
import { BlockSkeleton } from './BlockSkeleton';
import { ExportMenu } from './ExportMenu';
import { ChartTooltip, resolveToken } from './chartKit';
import { exportSuffix, workshopShortName } from './types';
import { useBlockQuery } from './useBlockQuery';
import type { QueryParams } from '../../../api/client';

export interface DowntimeBlockProps {
  query: QueryParams;
  refreshToken: number;
  periodLabel: string;
  equipmentMap: Map<string, Equipment>;
}

interface DowntimePayload {
  dynamics: DowntimeDynamicsPoint[];
  top: DowntimeRow[];
}

interface DetailSelection {
  equipmentId: string;
  label: string;
}

/** Блок 2: динамика простоев, топ-10 оборудования и детализация по единице. */
export function DowntimeBlock({
  query,
  refreshToken,
  periodLabel,
  equipmentMap,
}: DowntimeBlockProps) {
  const blockRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const [detail, setDetail] = useState<DetailSelection | null>(null);

  const downtimeQuery = useBlockQuery<DowntimePayload>(
    '/analytics/downtime',
    query,
    refreshToken,
  );
  const detailQuery = useApiQuery<DowntimeDetailRow[]>(
    detail ? '/analytics/downtime/' + encodeURIComponent(detail.equipmentId) : null,
  );

  const dynamics = capDowntimeDynamics(downtimeQuery.data?.dynamics ?? []);
  const top = downtimeQuery.data?.top ?? [];
  const totalHours = dynamics.reduce((sum, point) => sum + point.hours, 0);
  const lineColor = resolveToken('--warning');

  const openDetail = (row: DowntimeRow) => {
    const equipment = equipmentMap.get(row.equipmentId);
    setDetail({
      equipmentId: row.equipmentId,
      label: equipment ? equipment.name + ' · ' + equipment.model : row.equipmentId,
    });
  };

  const columns: Column<DowntimeRow>[] = [
    {
      key: 'equipment',
      header: 'Оборудование',
      width: '30%',
      sortValue: (row) => equipmentMap.get(row.equipmentId)?.name ?? row.equipmentId,
      render: (row) => {
        const equipment = equipmentMap.get(row.equipmentId);
        return (
          <span className="an-cell-name">
            <Link className="an-link an-cell-name__main" to={'/equipment/' + row.equipmentId}>
              {equipment?.name ?? row.equipmentId}
            </Link>
            <span className="an-cell-name__sub">
              {equipment ? equipment.model + ' · ' + equipment.inventoryNumber : row.equipmentId}
            </span>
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
      key: 'hours',
      header: 'Часы',
      width: 100,
      align: 'right',
      sortValue: (row) => row.hours,
      render: (row) => formatHours(row.hours),
    },
    {
      key: 'pct',
      header: '% от общего',
      width: 150,
      render: (row) => (
        <span className="an-pct">
          <span className="an-progress">
            <span
              className="an-progress__fill"
              style={{ width: Math.max(row.hours > 0 ? 2 : 0, Math.min(100, row.pct)) + '%' }}
            />
          </span>
          <span className="an-pct__value">{formatNumber(row.pct, 1)}%</span>
        </span>
      ),
      sortValue: (row) => row.pct,
    },
    {
      key: 'reason',
      header: 'Причина',
      width: '22%',
      render: (row) => <span className="an-muted">{row.reason || '—'}</span>,
      searchValue: (row) => row.reason,
    },
    {
      key: 'actions',
      header: '',
      width: 130,
      align: 'right',
      render: (row) => (
        <Button
          variant="ghost"
          size="sm"
          icon={<IconEye size={15} />}
          onClick={() => openDetail(row)}
        >
          Детализация
        </Button>
      ),
    },
  ];

  const detailColumns: Column<DowntimeDetailRow>[] = [
    {
      key: 'workOrderNumber',
      header: 'Заявка',
      width: 150,
      render: (row) => (
        <Link
          className="an-link mono"
          to={'/work-orders?search=' + encodeURIComponent(row.workOrderNumber)}
        >
          {row.workOrderNumber}
        </Link>
      ),
      sortValue: (row) => row.workOrderNumber,
    },
    {
      key: 'date',
      header: 'Дата',
      width: 120,
      align: 'right',
      render: (row) => formatDate(row.date),
      sortValue: (row) => row.date,
    },
    {
      key: 'hours',
      header: 'Часы',
      width: 90,
      align: 'right',
      render: (row) => formatHours(row.hours),
      sortValue: (row) => row.hours,
    },
    {
      key: 'reason',
      header: 'Причина',
      render: (row) => <span className="an-muted">{row.reason || '—'}</span>,
      searchValue: (row) => row.reason,
    },
  ];

  const handleCsv = () => {
    const columnsCsv: ExportColumn<DowntimeRow>[] = [
      {
        key: 'equipmentId',
        header: 'Оборудование',
        value: (row) => {
          const equipment = equipmentMap.get(row.equipmentId);
          return equipment ? equipment.name + ' ' + equipment.model : row.equipmentId;
        },
      },
      {
        key: 'workshopId',
        header: 'Цех',
        value: (row) => workshopShortName(row.workshopId),
      },
      { key: 'hours', header: 'Часы простоя' },
      { key: 'pct', header: 'Доля, %' },
      { key: 'reason', header: 'Причина' },
    ];
    exportToCsv('analytics-downtime-' + exportSuffix(query), columnsCsv, top);
  };

  const handlePng = () =>
    chartToPng(chartRef.current, 'analytics-downtime-' + exportSuffix(query) + '.png');
  const handlePdf = () => printBlock(blockRef.current, 'Анализ простоев · ' + periodLabel);

  const detailEquipment = detail ? equipmentMap.get(detail.equipmentId) : undefined;
  const detailTotal = (detailQuery.data ?? []).reduce((sum, row) => sum + row.hours, 0);

  return (
    <div className="an-block" ref={blockRef}>
      <Card
        title="Анализ простоев"
        subtitle="Динамика по дням периода и топ-10 оборудования по часам простоя"
        actions={
          <div className="an-block__actions">
            <span className="an-count">{formatHours(totalHours)}</span>
            <ExportMenu onPng={handlePng} onCsv={handleCsv} onPdf={handlePdf} />
          </div>
        }
      >
        {downtimeQuery.error ? (
          <ErrorState message={downtimeQuery.error} onRetry={downtimeQuery.refresh} />
        ) : downtimeQuery.loading && !downtimeQuery.data ? (
          <BlockSkeleton rows={5} />
        ) : (
          <div className="an-downtime">
            <div className="an-chart" ref={chartRef}>
              {dynamics.length === 0 || totalHours === 0 ? (
                <EmptyState
                  title="Простоев нет"
                  description="За выбранный период простои не зафиксированы."
                />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={dynamics} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickLine={false}
                      axisLine={false}
                      minTickGap={24}
                      tickFormatter={(value) =>
                        String(value).slice(8, 10) + '.' + String(value).slice(5, 7)
                      }
                    />
                    <YAxis
                      width={46}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(value) => formatNumber(Number(value))}
                    />
                    <Tooltip
                      cursor={{ stroke: 'var(--border-strong)' }}
                      content={
                        <ChartTooltip
                          labelFormatter={(label) => formatDate(String(label))}
                          valueFormatter={(value) => formatHours(value)}
                        />
                      }
                    />
                    <Line
                      type="monotone"
                      dataKey="hours"
                      name="Простои"
                      stroke={lineColor}
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4 }}
                      animationDuration={500}
                    />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>

            <div className="an-block__table-head">
              <div>
                <h4 className="an-block__table-title">Топ-10 оборудования по простоям</h4>
                <span className="an-block__table-subtitle">
                  Всего записей: {formatNumber(top.length)} · суммарно {formatHours(totalHours)}
                </span>
              </div>
            </div>

            <DataTable
              columns={columns}
              rows={top}
              loading={downtimeQuery.loading}
              rowKey={(row) => row.equipmentId}
              emptyText="Простоев за период нет"
              initialPageSize={10}
              pageSizeOptions={[10]}
            />
          </div>
        )}
      </Card>

      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={'Детализация простоев · ' + (detailEquipment ? detailEquipment.name : detail?.label ?? '')}
        size="lg"
        footer={
          <Button variant="secondary" onClick={() => setDetail(null)}>
            Закрыть
          </Button>
        }
      >
        {detail ? (
          <>
            <div className="an-modal-summary">
              <div className="an-modal-summary__item">
                <span className="an-modal-summary__label">Оборудование</span>
                <span className="an-modal-summary__value an-modal-summary__value--text">
                  {detailEquipment
                    ? detailEquipment.name + ' · ' + detailEquipment.model
                    : detail.label}
                </span>
              </div>
              <div className="an-modal-summary__item">
                <span className="an-modal-summary__label">Записей</span>
                <span className="an-modal-summary__value">
                  {detailQuery.data ? formatNumber(detailQuery.data.length) : '—'}
                </span>
              </div>
              <div className="an-modal-summary__item">
                <span className="an-modal-summary__label">Суммарно</span>
                <span className="an-modal-summary__value">
                  {detailQuery.data ? formatHours(detailTotal) : '—'}
                </span>
              </div>
            </div>
            {detailQuery.error ? (
              <ErrorState message={detailQuery.error} onRetry={detailQuery.refresh} />
            ) : (
              <DataTable
                columns={detailColumns}
                rows={detailQuery.data ?? []}
                loading={detailQuery.loading}
                emptyText="История простоев пуста"
                initialPageSize={10}
                pageSizeOptions={[10]}
              />
            )}
          </>
        ) : null}
      </Modal>
    </div>
  );
}
