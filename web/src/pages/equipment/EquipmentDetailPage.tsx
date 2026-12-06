import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  KpiCard,
  PriorityBadge,
  Skeleton,
  StatusBadge,
  Tabs,
} from '../../components/ui';
import type { Column } from '../../components/ui';
import {
  IconChevronLeft,
  IconClipboard,
  IconClock,
  IconPlus,
  IconWrench,
} from '../../components/ui/icons';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useAuth } from '../../store/auth';
import { WORK_ORDER_TYPE_LABELS } from '../../types';
import type {
  Brigade,
  MaintenanceScheduleEntry,
  MaintenanceType,
  WorkOrder,
} from '../../types';
import { formatDate, formatDateTime, formatHours, formatNumber } from '../../utils/format';
import { CreateWorkOrderModal } from '../workorders/components/CreateWorkOrderModal';
import { WorkOrderTypeBadge } from '../workorders/components/WorkOrderTypeBadge';
import { isWorkOrderActive } from '../workorders/components/types';
import { workshopFullName, workshopShortName } from '../workorders/components/workshops';
import { EquipmentStatusTimeline } from './components/EquipmentStatusTimeline';
import type { EquipmentDetailPayload } from './components/types';
import './equipment.css';

const TABS = [
  { id: 'info', label: 'Основная информация' },
  { id: 'orders', label: 'История заявок' },
  { id: 'schedule', label: 'История ТО' },
];

type TabId = 'info' | 'orders' | 'schedule';

function isTabId(value: string | null): value is TabId {
  return value === 'info' || value === 'orders' || value === 'schedule';
}

function timestamp(value?: string): number {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** Карточка оборудования: паспорт, история статусов, заявок и ТО. */
export default function EquipmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const detail = useApiQuery<EquipmentDetailPayload>(
    id ? '/equipment/' + encodeURIComponent(id) : null,
  );
  const typesQuery = useApiQuery<MaintenanceType[]>('/maintenance-types');
  const brigadesQuery = useApiQuery<Brigade[]>('/brigades');

  const [createOpen, setCreateOpen] = useState(false);
  const canCreate = hasRole(['master', 'engineer', 'admin']);

  const typeNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const type of typesQuery.data ?? []) map.set(type.id, type.name);
    return map;
  }, [typesQuery.data]);

  const brigadeCodes = useMemo(() => {
    const map = new Map<string, string>();
    for (const brigade of brigadesQuery.data ?? []) map.set(brigade.id, brigade.code);
    return map;
  }, [brigadesQuery.data]);

  const tabParam = searchParams.get('tab');
  const activeTab: TabId = isTabId(tabParam) ? tabParam : 'info';

  const changeTab = (next: string) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'info') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: true });
  };

  if (detail.loading && !detail.data) {
    return (
      <div className="page page-equipment">
        <div className="stack">
          <Skeleton h={38} w={360} />
          <Skeleton h={16} w={240} />
          <div className="eq-kpis">
            <Skeleton h={104} radius="var(--radius-md)" />
            <Skeleton h={104} radius="var(--radius-md)" />
            <Skeleton h={104} radius="var(--radius-md)" />
          </div>
          <Skeleton h={40} radius="var(--radius-sm)" />
          <div className="eq-detail__grid">
            <Skeleton h={380} radius="var(--radius-md)" />
            <Skeleton h={380} radius="var(--radius-md)" />
          </div>
        </div>
      </div>
    );
  }

  if (detail.error || !detail.data) {
    const notFound = detail.errorCode === 'NOT_FOUND';
    return (
      <div className="page page-equipment">
        <ErrorState
          title={notFound ? 'Оборудование не найдено' : undefined}
          message={detail.error ?? 'Не удалось загрузить карточку оборудования.'}
          onRetry={notFound ? undefined : detail.refresh}
        />
        <div className="eq-error-actions">
          <Button
            variant="secondary"
            icon={<IconChevronLeft size={16} />}
            onClick={() => navigate('/equipment')}
          >
            Назад к списку
          </Button>
        </div>
      </div>
    );
  }

  const { equipment } = detail.data;
  const workshop = detail.data.workshop;
  const workOrders = detail.data.workOrders ?? [];
  const schedule = detail.data.schedule ?? [];
  const history = detail.data.statusHistory ?? detail.data.history ?? [];

  const activeOrders = workOrders.filter((order) => isWorkOrderActive(order.status));
  const downtimeHours =
    detail.data.totalDowntimeHours ??
    workOrders.reduce((sum, order) => sum + (order.downtimeHours ?? 0), 0);

  const orderColumns: Column<WorkOrder>[] = [
    {
      key: 'number',
      header: '№',
      width: 142,
      sortValue: (row) => row.number,
      render: (row) => (
        <Link
          to={'/work-orders/' + encodeURIComponent(row.id)}
          className="eq-link-mono"
          onClick={(event) => event.stopPropagation()}
        >
          {row.number}
        </Link>
      ),
    },
    {
      key: 'type',
      header: 'Тип',
      width: 128,
      sortValue: (row) => WORK_ORDER_TYPE_LABELS[row.type],
      render: (row) => <WorkOrderTypeBadge type={row.type} />,
    },
    {
      key: 'status',
      header: 'Статус',
      width: 156,
      render: (row) => <StatusBadge status={row.status} kind="work_order" />,
    },
    {
      key: 'priority',
      header: 'Приоритет',
      width: 124,
      render: (row) => <PriorityBadge priority={row.priority} />,
    },
    {
      key: 'createdAt',
      header: 'Создана',
      width: 110,
      align: 'right',
      sortValue: (row) => timestamp(row.createdAt),
      render: (row) => formatDate(row.createdAt),
    },
    {
      key: 'plannedEnd',
      header: 'План. окончание',
      width: 132,
      align: 'right',
      sortValue: (row) => timestamp(row.plannedEnd),
      render: (row) => formatDate(row.plannedEnd),
    },
    {
      key: 'actualEnd',
      header: 'Факт. окончание',
      width: 132,
      align: 'right',
      sortValue: (row) => timestamp(row.actualEnd),
      render: (row) => formatDate(row.actualEnd),
    },
    {
      key: 'downtime',
      header: 'Простой',
      width: 100,
      align: 'right',
      sortValue: (row) => row.downtimeHours ?? 0,
      render: (row) => formatHours(row.downtimeHours),
    },
  ];

  const scheduleColumns: Column<MaintenanceScheduleEntry>[] = [
    {
      key: 'maintenanceType',
      header: 'Вид ТО',
      sortValue: (row) => typeNames.get(row.maintenanceTypeId) ?? row.maintenanceTypeId,
      render: (row) => typeNames.get(row.maintenanceTypeId) ?? row.maintenanceTypeId,
    },
    {
      key: 'plannedDate',
      header: 'Плановая дата',
      width: 140,
      align: 'right',
      sortValue: (row) => row.plannedDate,
      render: (row) => formatDate(row.plannedDate),
    },
    {
      key: 'status',
      header: 'Статус',
      width: 156,
      render: (row) => <StatusBadge status={row.status} kind="schedule" />,
    },
    {
      key: 'brigade',
      header: 'Бригада',
      width: 140,
      render: (row) =>
        row.brigadeId ? (
          brigadeCodes.get(row.brigadeId) ?? row.brigadeId
        ) : (
          <span className="faint">—</span>
        ),
    },
    {
      key: 'note',
      header: 'Примечание',
      render: (row) => row.note ?? <span className="faint">—</span>,
    },
  ];

  return (
    <div className="page page-equipment">
      <div className="page-head eq-detail__head">
        <div className="page-title">
          <div className="eq-detail__title-row">
            <h1 className="eq-detail__title">{equipment.name}</h1>
            <StatusBadge status={equipment.status} kind="equipment" />
          </div>
          <div className="eq-detail__subtitle">
            <span className="eq-detail__inv">{equipment.inventoryNumber}</span>
            <span className="eq-detail__sep" aria-hidden="true">
              ·
            </span>
            <span className="eq-detail__model">{equipment.model}</span>
            <span className="eq-detail__sep" aria-hidden="true">
              ·
            </span>
            <span>{workshop?.shortName ?? workshopShortName(equipment.workshopId)}</span>
            {equipment.location ? (
              <>
                <span className="eq-detail__sep" aria-hidden="true">
                  ·
                </span>
                <span>{equipment.location}</span>
              </>
            ) : null}
          </div>
        </div>

        <div className="eq-actions">
          {canCreate ? (
            <Button icon={<IconPlus size={16} />} onClick={() => setCreateOpen(true)}>
              Создать заявку
            </Button>
          ) : null}
          <Button
            variant="secondary"
            icon={<IconChevronLeft size={16} />}
            onClick={() => navigate('/equipment')}
          >
            Назад
          </Button>
        </div>
      </div>

      <div className="eq-kpis">
        <KpiCard
          title="Всего заявок"
          value={formatNumber(workOrders.length)}
          subtitle="за всё время"
          icon={<IconClipboard size={18} />}
        />
        <KpiCard
          title="В работе сейчас"
          value={formatNumber(activeOrders.length)}
          subtitle="активные заявки"
          tone={activeOrders.length > 0 ? 'warning' : 'default'}
          icon={<IconWrench size={18} />}
        />
        <KpiCard
          title="Суммарный простой"
          value={formatHours(downtimeHours)}
          subtitle="по заявкам оборудования"
          tone={downtimeHours > 0 ? 'danger' : 'default'}
          icon={<IconClock size={18} />}
        />
      </div>

      <Tabs tabs={TABS} active={activeTab} onChange={changeTab} className="eq-tabs" />

      {activeTab === 'info' ? (
        <div className="eq-detail__grid">
          <Card title="Основная информация" subtitle="Паспортные данные оборудования">
            <dl className="eq-info">
              <div className="eq-info__row">
                <dt>Инвентарный №</dt>
                <dd className="eq-inv">{equipment.inventoryNumber}</dd>
              </div>
              <div className="eq-info__row">
                <dt>Заводской №</dt>
                <dd>{equipment.factoryNumber ?? <span className="faint">—</span>}</dd>
              </div>
              <div className="eq-info__row">
                <dt>Модель</dt>
                <dd className="eq-model">{equipment.model}</dd>
              </div>
              <div className="eq-info__row">
                <dt>Производитель</dt>
                <dd>{equipment.manufacturer ?? <span className="faint">—</span>}</dd>
              </div>
              <div className="eq-info__row">
                <dt>Цех</dt>
                <dd>{workshop?.name ?? workshopFullName(equipment.workshopId)}</dd>
              </div>
              <div className="eq-info__row">
                <dt>Местоположение</dt>
                <dd>{equipment.location ?? <span className="faint">—</span>}</dd>
              </div>
              <div className="eq-info__row">
                <dt>Дата ввода в эксплуатацию</dt>
                <dd>{formatDate(equipment.commissioningDate)}</dd>
              </div>
              <div className="eq-info__row">
                <dt>Дата ввода в работу</dt>
                <dd>{formatDate(equipment.startDate)}</dd>
              </div>
              <div className="eq-info__row">
                <dt>Гарантия до</dt>
                <dd>{formatDate(equipment.warrantyUntil)}</dd>
              </div>
              <div className="eq-info__row">
                <dt>Статус</dt>
                <dd>
                  <StatusBadge status={equipment.status} kind="equipment" />
                </dd>
              </div>
              <div className="eq-info__row">
                <dt>Создано</dt>
                <dd>{formatDateTime(equipment.createdAt)}</dd>
              </div>
              <div className="eq-info__row">
                <dt>Обновлено</dt>
                <dd>{formatDateTime(equipment.updatedAt)}</dd>
              </div>
              <div className="eq-info__row">
                <dt>Паспорт</dt>
                <dd>
                  {equipment.passportUrl ? (
                    <a href={equipment.passportUrl} target="_blank" rel="noreferrer">
                      Открыть паспорт
                    </a>
                  ) : (
                    <span className="faint">—</span>
                  )}
                </dd>
              </div>
            </dl>
          </Card>

          <Card
            title="История статусов"
            subtitle={history.length > 0 ? 'Изменений: ' + history.length : undefined}
          >
            {history.length > 0 ? (
              <EquipmentStatusTimeline events={history} />
            ) : (
              <EmptyState
                title="История статусов пуста"
                description="По этому оборудованию ещё не фиксировались изменения статуса."
                icon={<IconClock size={26} />}
              />
            )}
          </Card>
        </div>
      ) : activeTab === 'orders' ? (
        <Card
          title="История заявок"
          subtitle={
            workOrders.length > 0 ? 'Всего заявок: ' + formatNumber(workOrders.length) : undefined
          }
          padded={false}
        >
          {workOrders.length > 0 ? (
            <DataTable<WorkOrder>
              columns={orderColumns}
              rows={workOrders}
              emptyText="По этому оборудованию заявок не найдено"
              onRowClick={(row) => navigate('/work-orders/' + encodeURIComponent(row.id))}
              rowKey={(row) => row.id}
              initialPageSize={25}
              pageSizeOptions={[25, 50, 100]}
            />
          ) : (
            <div className="eq-empty-tab">
              <EmptyState
                title="Заявок пока нет"
                description="По этому оборудованию ещё не создавалось заявок на ремонт."
                icon={<IconClipboard size={26} />}
              />
            </div>
          )}
        </Card>
      ) : (
        <Card
          title="История ТО"
          subtitle={schedule.length > 0 ? 'Записей: ' + formatNumber(schedule.length) : undefined}
          padded={false}
        >
          {schedule.length > 0 ? (
            <DataTable<MaintenanceScheduleEntry>
              columns={scheduleColumns}
              rows={schedule}
              emptyText="По этому оборудованию ТО не планировалось"
              rowKey={(row) => row.id}
              initialPageSize={25}
              pageSizeOptions={[25, 50, 100]}
            />
          ) : (
            <div className="eq-empty-tab">
              <EmptyState
                title="История ТО пуста"
                description="По этому оборудованию ещё не было записей в графике технического обслуживания."
                icon={<IconWrench size={26} />}
              />
            </div>
          )}
        </Card>
      )}

      <CreateWorkOrderModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        presetEquipmentId={equipment.id}
        onCreated={(workOrder) => navigate('/work-orders/' + encodeURIComponent(workOrder.id))}
      />
    </div>
  );
}
