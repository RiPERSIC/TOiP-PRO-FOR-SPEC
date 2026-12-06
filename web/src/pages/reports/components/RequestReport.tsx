import {
  Badge,
  Card,
  IconAlert,
  IconCheck,
  IconClipboard,
  IconClock,
  KpiCard,
  StatusBadge,
} from '../../../components/ui';
import type { WorkOrderStatus } from '../../../types';
import { formatDate, formatDuration, formatNumber } from '../../../utils/format';
import { DonutPanel } from './DonutPanel';
import { ReportTable } from './ReportTable';
import type { ReportColumn } from './ReportTable';
import type { RequestsReport, WorkOrderRow } from './reportTypes';

const ACTIVE_STATUSES: WorkOrderStatus[] = ['created', 'assigned', 'in_progress', 'awaiting_parts'];

function equipmentOf(row: WorkOrderRow): string {
  if (row.equipmentName) return row.equipmentName;
  return row.equipmentId;
}

export function RequestReport({ report }: { report: RequestsReport }) {
  const loaded = report.orders.length;
  const created = Math.max(loaded, report.ordersTotal ?? 0);
  const truncated = created > loaded;
  const completed = report.orders.filter(
    (order) => order.status === 'completed' || order.status === 'closed',
  ).length;
  const overdue = report.orders.filter(
    (order) =>
      order.isOverdue === true ||
      (ACTIVE_STATUSES.includes(order.status) &&
        Boolean(order.plannedEnd) &&
        new Date(order.plannedEnd as string).getTime() < Date.now()),
  ).length;
  const totalByStatus = report.statuses.reduce((sum, row) => sum + row.count, 0);
  const weightedDays = report.statuses.reduce((sum, row) => sum + row.avgDays * row.count, 0);
  const avgDays = totalByStatus > 0 ? weightedDays / totalByStatus : 0;

  const statusColumns: ReportColumn<(typeof report.statuses)[number]>[] = [
    {
      key: 'status',
      header: 'Статус',
      width: 180,
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'count',
      header: 'Заявок',
      width: 90,
      align: 'right',
      render: (row) => <strong>{formatNumber(row.count)}</strong>,
    },
    {
      key: 'pct',
      header: 'Доля',
      width: 160,
      render: (row) => (
        <div className="page-reports__pct">
          <span className="page-reports__pct-track">
            <span className="page-reports__pct-fill" style={{ width: row.pct + '%' }} />
          </span>
          <span className="page-reports__pct-value">{formatNumber(row.pct, 1)}%</span>
        </div>
      ),
    },
    {
      key: 'avg',
      header: 'Ср. время',
      width: 110,
      align: 'right',
      render: (row) => formatDuration(row.avgDays),
    },
  ];

  const orderColumns: ReportColumn<WorkOrderRow>[] = [
    {
      key: 'number',
      header: '№ заявки',
      width: 118,
      render: (row) => <span className="mono">{row.number}</span>,
    },
    {
      key: 'equipment',
      header: 'Оборудование',
      render: (row) => (
        <span className="page-reports__cell-stack">
          <strong>{equipmentOf(row)}</strong>
          {row.equipmentModel ? <span>{row.equipmentModel}</span> : null}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Статус',
      width: 165,
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'created',
      header: 'Создана',
      width: 104,
      align: 'right',
      render: (row) => formatDate(row.createdAt),
    },
    {
      key: 'dates',
      header: 'План / факт',
      width: 180,
      align: 'right',
      render: (row) => (
        <span className="page-reports__cell-stack page-reports__cell-stack--compact">
          <span>план: {formatDate(row.plannedEnd)}</span>
          <span>факт: {formatDate(row.actualEnd)}</span>
        </span>
      ),
    },
    {
      key: 'brigade',
      header: 'Бригада',
      width: 128,
      render: (row) => row.brigadeCode || row.brigadeId || '—',
    },
  ];

  return (
    <>
      <div className="page-reports__kpis">
        <KpiCard
          title="Создано заявок"
          value={formatNumber(created)}
          subtitle="за выбранный период"
          icon={<IconClipboard size={18} />}
        />
        <KpiCard
          title="Выполнено"
          value={formatNumber(completed)}
          subtitle="выполнены и закрыты"
          tone="success"
          icon={<IconCheck size={18} />}
        />
        <KpiCard
          title="Просрочено"
          value={formatNumber(overdue)}
          subtitle="активные сверх срока"
          tone={overdue > 0 ? 'danger' : 'default'}
          icon={<IconAlert size={18} />}
        />
        <KpiCard
          title="Среднее время"
          value={formatDuration(avgDays)}
          subtitle="от создания до завершения"
          icon={<IconClock size={18} />}
        />
      </div>

      <div className="page-reports__overview">
        <Card title="Заявки по статусам" className="page-reports__overview-status">
          <ReportTable columns={statusColumns} rows={report.statuses} emptyText="Нет заявок за период" />
        </Card>
        <Card
          title="Структура по типам"
          subtitle="Распределение заявок периода"
          className="page-reports__overview-donut"
        >
          <DonutPanel data={report.typeSlices} colors={['var(--primary)', 'var(--info)', 'var(--warning)']} />
        </Card>
        <Card
          title="Структура по приоритетам"
          subtitle="Критичность работ"
          className="page-reports__overview-donut"
        >
          <DonutPanel
            data={report.prioritySlices}
            colors={['var(--pr-low)', 'var(--pr-medium)', 'var(--pr-high)', 'var(--pr-critical)']}
          />
        </Card>
      </div>

      <Card
        title="Реестр заявок за период"
        subtitle="Заявки, созданные в выбранном периоде"
        actions={<Badge color="blue">{formatNumber(loaded)}{truncated ? ' из ' + formatNumber(created) : ''} записей</Badge>}
        padded={false}
        className="page-reports__panel page-reports__panel--registry"
      >
        {truncated ? (
          <p className="page-reports__preview-note">
            Предпросмотр ограничен {formatNumber(loaded)} заявками; PDF-файл содержит полный отчёт.
          </p>
        ) : null}
        <ReportTable columns={orderColumns} rows={report.orders} maxHeight={520} />
      </Card>
    </>
  );
}
