import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Button,
  Card,
  DataTable,
  ErrorState,
  Field,
  Input,
  PriorityBadge,
  Select,
  Skeleton,
  StatusBadge,
} from '../../components/ui';
import type { Column } from '../../components/ui';
import { IconPlus, IconRefresh } from '../../components/ui/icons';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useAuth } from '../../store/auth';
import {
  PRIORITY_LABELS,
  WORK_ORDER_STATUS_LABELS,
  WORK_ORDER_TYPE_LABELS,
} from '../../types';
import type {
  Paginated,
  Priority,
  WorkOrderStatus,
  WorkOrderType,
} from '../../types';
import { formatDate, formatNumber } from '../../utils/format';
import { CreateWorkOrderModal } from './components/CreateWorkOrderModal';
import { ServerPager } from './components/ServerPager';
import { WorkOrderTypeBadge } from './components/WorkOrderTypeBadge';
import { WORKSHOPS, workshopShortName } from './components/workshops';
import type { BrigadeWithLoad, WorkOrderListItem } from './components/types';
import './workorders.css';

const PRIORITY_RANK: Record<Priority, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

const STATUS_OPTIONS = (Object.keys(WORK_ORDER_STATUS_LABELS) as WorkOrderStatus[]).map((value) => ({
  value,
  label: WORK_ORDER_STATUS_LABELS[value],
}));

const PRIORITY_OPTIONS = (Object.keys(PRIORITY_LABELS) as Priority[]).map((value) => ({
  value,
  label: PRIORITY_LABELS[value],
}));

const TYPE_OPTIONS = (Object.keys(WORK_ORDER_TYPE_LABELS) as WorkOrderType[]).map((value) => ({
  value,
  label: WORK_ORDER_TYPE_LABELS[value],
}));

const WORKSHOP_OPTIONS = WORKSHOPS.map((workshop) => ({
  value: workshop.id,
  label: workshop.shortName,
}));

const PAGE_SIZES = [25, 50, 100];

function timestamp(value?: string): number {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** Реестр заявок с фильтрами по URL и серверной пагинацией. */
export default function WorkOrdersPage() {
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const status = searchParams.get('status') ?? '';
  const priority = searchParams.get('priority') ?? '';
  const workOrderType = searchParams.get('type') ?? '';
  const workshopId = searchParams.get('workshopId') ?? '';
  const brigadeId = searchParams.get('brigadeId') ?? '';
  const search = searchParams.get('search') ?? '';

  const SORT_KEYS = ['createdAt', 'number', 'priority', 'plannedEnd'] as const;
  const sortRaw = searchParams.get('sort') ?? 'createdAt';
  const sortKey = (SORT_KEYS as readonly string[]).includes(sortRaw)
    ? (sortRaw as (typeof SORT_KEYS)[number])
    : 'createdAt';
  const sortDir: 'asc' | 'desc' = searchParams.get('order') === 'asc' ? 'asc' : 'desc';

  const pageRaw = Number(searchParams.get('page') ?? '1');
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? Math.floor(pageRaw) : 1;
  const pageSizeRaw = Number(searchParams.get('pageSize') ?? '25');
  const pageSize = PAGE_SIZES.includes(pageSizeRaw) ? pageSizeRaw : 25;

  const [searchDraft, setSearchDraft] = useState(search);
  const [createOpen, setCreateOpen] = useState(false);

  const query = useMemo(
    () => ({
      status: status || undefined,
      priority: priority || undefined,
      type: workOrderType || undefined,
      workshopId: workshopId || undefined,
      brigadeId: brigadeId || undefined,
      search: search || undefined,
      sort: sortKey,
      order: sortDir,
      page,
      pageSize,
    }),
    [status, priority, workOrderType, workshopId, brigadeId, search, sortKey, sortDir, page, pageSize],
  );

  const { data, loading, error, refresh } = useApiQuery<Paginated<WorkOrderListItem>>(
    '/work-orders',
    { query },
  );
  const brigadesQuery = useApiQuery<BrigadeWithLoad[]>('/brigades');
  const canCreate = hasRole(['master', 'engineer', 'admin']);

  const updateFilter = useCallback(
    (key: string, value: string) => {
      const next = new URLSearchParams(searchParams);
      if (value) next.set(key, value);
      else next.delete(key);
      next.delete('page');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const resetFilters = useCallback(() => {
    setSearchDraft('');
    const next = new URLSearchParams();
    if (pageSize !== 25) next.set('pageSize', String(pageSize));
    setSearchParams(next, { replace: true });
  }, [pageSize, setSearchParams]);

  const changePage = useCallback(
    (nextPage: number) => {
      const next = new URLSearchParams(searchParams);
      if (nextPage <= 1) next.delete('page');
      else next.set('page', String(nextPage));
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const changePageSize = useCallback(
    (nextSize: number) => {
      const next = new URLSearchParams(searchParams);
      if (nextSize === 25) next.delete('pageSize');
      else next.set('pageSize', String(nextSize));
      next.delete('page');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const changeSort = useCallback(
    (nextKey: string | null, nextDir: 'asc' | 'desc') => {
      const next = new URLSearchParams(searchParams);
      if (!nextKey || (nextKey === 'createdAt' && nextDir === 'desc')) {
        next.delete('sort');
        next.delete('order');
      } else {
        next.set('sort', nextKey);
        next.set('order', nextDir);
      }
      next.delete('page');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  // Синхронизация строки поиска при изменении URL (переход из поиска/аналитики, сброс).
  useEffect(() => {
    setSearchDraft(search);
  }, [search]);

  // Живой поиск с задержкой, чтобы не отправлять запрос на каждый символ.
  useEffect(() => {
    if (searchDraft === search) return;
    const timer = window.setTimeout(() => updateFilter('search', searchDraft), 400);
    return () => window.clearTimeout(timer);
  }, [searchDraft, search, updateFilter]);

  // Если страница оказалась за пределами выдачи — возвращаемся к последней.
  useEffect(() => {
    if (!data) return;
    const lastPage = Math.max(1, Math.ceil(data.total / pageSize));
    if (page > lastPage) changePage(lastPage);
  }, [data, page, pageSize, changePage]);

  const columns: Column<WorkOrderListItem>[] = [
    {
      key: 'number',
      header: '№',
      width: 148,
      sortValue: (row) => row.number,
      render: (row) => (
        <Link
          to={'/work-orders/' + encodeURIComponent(row.id)}
          className="wo-number"
          onClick={(event) => event.stopPropagation()}
        >
          {row.number}
        </Link>
      ),
    },
    {
      key: 'equipment',
      header: 'Оборудование',
      render: (row) => (
        <div className="wo-eq">
          <span className="wo-eq__name">{row.equipmentName || row.equipmentId}</span>
          <span className="wo-eq__model">{row.equipmentModel || '—'}</span>
        </div>
      ),
    },
    {
      key: 'workshop',
      header: 'Цех',
      width: 110,
      render: (row) => workshopShortName(row.workshopId),
    },
    {
      key: 'type',
      header: 'Тип',
      width: 128,
      render: (row) => <WorkOrderTypeBadge type={row.type} />,
    },
    {
      key: 'priority',
      header: 'Приоритет',
      width: 124,
      sortValue: (row) => PRIORITY_RANK[row.priority],
      render: (row) => <PriorityBadge priority={row.priority} />,
    },
    {
      key: 'status',
      header: 'Статус',
      width: 160,
      render: (row) => <StatusBadge status={row.status} kind="work_order" />,
    },
    {
      key: 'brigade',
      header: 'Бригада',
      width: 120,
      render: (row) =>
        row.brigadeCode ? (
          <span className="wo-brigade">{row.brigadeCode}</span>
        ) : (
          <span className="faint">—</span>
        ),
    },
    {
      key: 'plannedEnd',
      header: 'План. срок',
      width: 130,
      align: 'right',
      sortValue: (row) => timestamp(row.plannedEnd),
      render: (row) =>
        row.plannedEnd ? (
          <span
            className={row.isOverdue ? 'wo-overdue' : undefined}
            title={row.isOverdue ? 'Срок выполнения просрочен' : undefined}
          >
            {formatDate(row.plannedEnd)}
            {row.isOverdue ? <span className="wo-overdue__dot" aria-hidden="true" /> : null}
          </span>
        ) : (
          <span className="faint">—</span>
        ),
    },
    {
      key: 'createdAt',
      header: 'Создана',
      width: 110,
      align: 'right',
      sortValue: (row) => timestamp(row.createdAt),
      render: (row) => formatDate(row.createdAt),
    },
  ];

  return (
    <div className="page page-workorders">
      <div className="page-head">
        <div className="page-title">
          <h1>Заявки</h1>
          <span className="subtitle">Реестр заявок на ремонт и техническое обслуживание</span>
        </div>
        <div className="wo-head-actions">
          <span className="wo-count">
            {loading && !data ? (
              <Skeleton w={110} h={14} />
            ) : (
              <>
                Найдено: <strong>{formatNumber(data?.total ?? 0)}</strong>
              </>
            )}
          </span>
          {canCreate ? (
            <Button icon={<IconPlus size={16} />} onClick={() => setCreateOpen(true)}>
              Создать заявку
            </Button>
          ) : null}
        </div>
      </div>

      <Card className="wo-filters-card">
        <div className="wo-filters">
          <Field label="Поиск" htmlFor="wo-filter-search" className="wo-filters__search">
            <Input
              id="wo-filter-search"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder="Номер, описание или оборудование"
            />
          </Field>
          <Field label="Статус" htmlFor="wo-filter-status">
            <Select
              id="wo-filter-status"
              value={status}
              onChange={(value) => updateFilter('status', value)}
              options={STATUS_OPTIONS}
              placeholder="Все статусы"
            />
          </Field>
          <Field label="Приоритет" htmlFor="wo-filter-priority">
            <Select
              id="wo-filter-priority"
              value={priority}
              onChange={(value) => updateFilter('priority', value)}
              options={PRIORITY_OPTIONS}
              placeholder="Все приоритеты"
            />
          </Field>
          <Field label="Тип" htmlFor="wo-filter-type">
            <Select
              id="wo-filter-type"
              value={workOrderType}
              onChange={(value) => updateFilter('type', value)}
              options={TYPE_OPTIONS}
              placeholder="Все типы"
            />
          </Field>
          <Field label="Цех" htmlFor="wo-filter-workshop">
            <Select
              id="wo-filter-workshop"
              value={workshopId}
              onChange={(value) => updateFilter('workshopId', value)}
              options={WORKSHOP_OPTIONS}
              placeholder="Все цеха"
            />
          </Field>
          <Field label="Бригада" htmlFor="wo-filter-brigade">
            <Select
              id="wo-filter-brigade"
              value={brigadeId}
              onChange={(value) => updateFilter('brigadeId', value)}
              options={(brigadesQuery.data ?? []).map((brigade) => ({
                value: brigade.id,
                label: brigade.code,
              }))}
              placeholder="Все бригады"
            />
          </Field>
          <div className="wo-filters__actions">
            <Button
              variant="secondary"
              icon={<IconRefresh size={15} />}
              onClick={resetFilters}
            >
              Сбросить
            </Button>
          </div>
        </div>
      </Card>

      {error ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <div className="page-workorders__table">
          <DataTable<WorkOrderListItem>
            key={pageSize}
            columns={columns}
            rows={data?.items ?? []}
            loading={loading}
            emptyText="По выбранным фильтрам заявок не найдено"
            onRowClick={(row) => navigate('/work-orders/' + encodeURIComponent(row.id))}
            initialPageSize={pageSize}
            rowKey={(row) => row.id}
            sortKey={sortKey}
            sortDir={sortDir}
            onSortChange={changeSort}
            footer={
              <ServerPager
                page={page}
                pageSize={pageSize}
                total={data?.total ?? 0}
                loading={loading}
                onPageChange={changePage}
                onPageSizeChange={changePageSize}
              />
            }
          />
        </div>
      )}

      <CreateWorkOrderModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(workOrder) => {
          navigate('/work-orders/' + encodeURIComponent(workOrder.id));
        }}
      />
    </div>
  );
}
