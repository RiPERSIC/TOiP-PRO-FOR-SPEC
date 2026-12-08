import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  ErrorState,
  Input,
  Select,
  StatusBadge,
  useToast,
} from '../../components/ui';
import type { Column } from '../../components/ui';
import {
  IconCalendar,
  IconClipboard,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
  IconX,
} from '../../components/ui/icons';
import { http } from '../../api/client';
import { describeApiError } from '../../api/errors';
import { useApiPagedQuery, useApiQuery } from '../../hooks/useApiQuery';
import { ROUTES } from '../../routes';
import { useAuth } from '../../store/auth';
import { SCHEDULE_STATUS_LABELS } from '../../types';
import type {
  Equipment,
  MaintenanceType,
  Paginated,
  ScheduleStatus,
  WorkOrder,
} from '../../types';
import { formatDate } from '../../utils/format';
import { CalendarMonth } from './components/CalendarMonth';
import { ScheduleFormModal } from './components/ScheduleFormModal';
import { CALENDAR_LEGEND, WORKSHOPS } from './components/types';
import type { BrigadeRow, ScheduleRow } from './components/types';
import { MOCK_TODAY, TODAY_DAY, dayDiff, monthRange } from './components/date';
import './schedule.css';

const STATUS_OPTIONS = (Object.keys(SCHEDULE_STATUS_LABELS) as ScheduleStatus[]).map((status) => ({
  value: status,
  label: SCHEDULE_STATUS_LABELS[status],
}));

const REQUESTABLE_STATUSES: ScheduleStatus[] = ['planned', 'assigned', 'overdue'];

function errorMessage(error: unknown, fallback: string): string {
  return describeApiError(error, fallback);
}

function plannedDateClass(entry: ScheduleRow): string {
  if (entry.status === 'done' || entry.status === 'canceled') return '';
  if (entry.status === 'overdue' || entry.plannedDate < TODAY_DAY) return 'is-overdue';
  const diff = dayDiff(TODAY_DAY, entry.plannedDate);
  if (diff >= 0 && diff <= 3) return 'is-soon';
  return '';
}

export default function SchedulePage() {
  const toast = useToast();
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const canManage = hasRole(['admin', 'engineer', 'master']);

  const [status, setStatus] = useState('');
  const [typeId, setTypeId] = useState('');
  const [workshopId, setWorkshopId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [month, setMonth] = useState<Date>(() => new Date(MOCK_TODAY.getFullYear(), MOCK_TODAY.getMonth(), 1));
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduleRow | null>(null);
  const [deleting, setDeleting] = useState<ScheduleRow | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [requestingId, setRequestingId] = useState<string | null>(null);

  const typesQuery = useApiQuery<MaintenanceType[]>('/maintenance-types');
  const equipmentQuery = useApiQuery<Paginated<Equipment>>('/equipment', {
    query: { page: 1, pageSize: 200 },
  });
  const brigadesQuery = useApiQuery<BrigadeRow[]>('/brigades');

  const scheduleQuery = useApiQuery<Paginated<ScheduleRow>>('/maintenance-schedule', {
    query: {
      status: status || undefined,
      maintenanceTypeId: typeId || undefined,
      workshopId: workshopId || undefined,
      from: selectedDay || from || undefined,
      to: selectedDay || to || undefined,
      search: search.trim() || undefined,
      page: 1,
      pageSize: 200,
    },
  });

  const range = monthRange(month);
  // В месяце может быть больше 200 записей: собираем до 5 страниц по 200.
  const calendarQuery = useApiPagedQuery<ScheduleRow>('/maintenance-schedule', {
    query: { from: range.from, to: range.to },
    pageSize: 200,
    maxPages: 5,
  });

  const rows = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    return (scheduleQuery.data?.items ?? []).filter((entry) => {
      if (typeId && entry.maintenanceTypeId !== typeId) return false;
      if (!normalized) return true;
      return (
        entry.equipmentName +
        ' ' +
        entry.equipmentModel +
        ' ' +
        entry.equipmentInventoryNumber
      )
        .toLowerCase()
        .includes(normalized);
    });
  }, [scheduleQuery.data, typeId, search]);

  const calendarEntries = calendarQuery.data?.items ?? [];
  const types = typesQuery.data ?? [];
  const equipment = equipmentQuery.data?.items ?? [];
  const brigades = brigadesQuery.data ?? [];

  const refreshAll = () => {
    scheduleQuery.refresh();
    calendarQuery.refresh();
  };

  const resetFilters = () => {
    setStatus('');
    setTypeId('');
    setWorkshopId('');
    setFrom('');
    setTo('');
    setSearch('');
    setSelectedDay(null);
  };

  const changeMonth = (delta: number) => {
    setSelectedDay(null);
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  };

  const handleToday = () => {
    setSelectedDay(null);
    setMonth(new Date(MOCK_TODAY.getFullYear(), MOCK_TODAY.getMonth(), 1));
  };

  const handleSelectDay = (day: string) => {
    setSelectedDay((current) => (current === day ? null : day));
  };

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (entry: ScheduleRow) => {
    setEditing(entry);
    setFormOpen(true);
  };

  const handleSaved = () => {
    setEditing(null);
    refreshAll();
  };

  const handleCreateRequest = async (entry: ScheduleRow) => {
    setRequestingId(entry.id);
    try {
      const response = await http.post<WorkOrder>('/maintenance-schedule/' + entry.id + '/create-request');
      const workOrder = response.data;
      if (!workOrder) throw new Error(response.message || 'Заявка не создана.');
      toast.success(response.message || 'Заявка создана.');
      refreshAll();
      setRequestingId(null);
      navigate(ROUTES.workOrders + '/' + workOrder.id);
    } catch (error) {
      setRequestingId(null);
      toast.error(errorMessage(error, 'Не удалось создать заявку.'));
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setDeleteLoading(true);
    try {
      const response = await http.del('/maintenance-schedule/' + deleting.id);
      toast.success(response.message || 'Запись графика удалена.');
      refreshAll();
    } catch (error) {
      toast.error(errorMessage(error, 'Не удалось удалить запись.'));
    } finally {
      setDeleteLoading(false);
      setDeleting(null);
    }
  };

  const columns: Column<ScheduleRow>[] = [
    {
      key: 'equipment',
      header: 'Оборудование',
      width: '32%',
      sortValue: (entry) => entry.equipmentName,
      searchValue: (entry) => entry.equipmentName + ' ' + entry.equipmentModel + ' ' + entry.equipmentInventoryNumber,
      render: (entry) => (
        <div className="page-schedule__equipment">
          <span className="page-schedule__equipment-name">{entry.equipmentName || entry.equipmentId}</span>
          <span className="page-schedule__equipment-meta">
            {entry.equipmentModel}
            {entry.equipmentInventoryNumber ? ' · инв. ' + entry.equipmentInventoryNumber : ''}
          </span>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Вид ТО',
      width: 170,
      sortValue: (entry) => entry.maintenanceTypeId,
      render: (entry) => (
        <div className="page-schedule__type">
          <Badge color="blue">{entry.maintenanceTypeId}</Badge>
          <span className="page-schedule__type-name">{entry.maintenanceTypeName || '—'}</span>
        </div>
      ),
    },
    {
      key: 'plannedDate',
      header: 'Плановая дата',
      width: 150,
      align: 'right',
      sortValue: (entry) => entry.plannedDate,
      render: (entry) => (
        <span className={'page-schedule__date ' + plannedDateClass(entry)}>
          {formatDate(entry.plannedDate)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Статус',
      width: 155,
      sortValue: (entry) => entry.status,
      render: (entry) => <StatusBadge status={entry.status} kind="schedule" />,
    },
    {
      key: 'brigade',
      header: 'Бригада',
      width: 130,
      sortValue: (entry) => entry.brigadeCode ?? '',
      render: (entry) => entry.brigadeCode ?? <span className="page-schedule__muted">—</span>,
    },
  ];

  if (canManage) {
    columns.push({
      key: 'actions',
      header: 'Действия',
      width: 252,
      align: 'right',
      render: (entry) => (
        <div className="page-schedule__actions">
          {REQUESTABLE_STATUSES.includes(entry.status) ? (
            <Button
              size="sm"
              variant="secondary"
              icon={<IconClipboard size={15} />}
              loading={requestingId === entry.id}
              onClick={() => handleCreateRequest(entry)}
            >
              Создать заявку
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="page-schedule__icon-btn"
            icon={<IconPencil size={15} />}
            aria-label={'Изменить запись от ' + formatDate(entry.plannedDate)}
            title="Изменить"
            onClick={() => openEdit(entry)}
          />
          <Button
            size="sm"
            variant="ghost"
            className="page-schedule__icon-btn"
            icon={<IconTrash size={15} />}
            aria-label={'Удалить запись от ' + formatDate(entry.plannedDate)}
            title="Удалить"
            onClick={() => setDeleting(entry)}
          />
        </div>
      ),
    });
  }

  const emptyText = selectedDay
    ? 'На выбранную дату записей нет'
    : status || typeId || workshopId || from || to || search
      ? 'По выбранным фильтрам записей не найдено'
      : 'Записей графика ТО нет';

  return (
    <div className="page page-schedule">
      <div className="page-head">
        <div className="page-title">
          <h1>График планового ТО</h1>
          <span className="subtitle">Планирование, контроль сроков и создание заявок по обслуживанию оборудования</span>
        </div>
        {canManage ? (
          <Button icon={<IconPlus size={16} />} onClick={openCreate}>
            Добавить запись ТО
          </Button>
        ) : null}
      </div>

      <section className="page-schedule__calendar-card">
        <CalendarMonth
          month={month}
          entries={calendarEntries}
          selectedDay={selectedDay}
          loading={calendarQuery.loading}
          error={calendarQuery.error}
          onRetry={calendarQuery.refresh}
          onPrev={() => changeMonth(-1)}
          onNext={() => changeMonth(1)}
          onToday={handleToday}
          onSelectDay={handleSelectDay}
        />
        <div className="page-schedule__legend">
          <span className="page-schedule__legend-title">Легенда</span>
          {CALENDAR_LEGEND.map((item) => (
            <span key={item.status} className="page-schedule__legend-item">
              <span className={'page-schedule-calendar__dot is-' + item.status} aria-hidden="true" />
              {item.label}
            </span>
          ))}
        </div>
      </section>

      <section className="page-schedule__table-block">
        <div className="page-schedule__table-head">
          <div>
            <h2 className="page-schedule__table-title">Записи графика</h2>
            <span className="page-schedule__table-subtitle">
              Найдено записей: {rows.length}
              {selectedDay ? ' за ' + formatDate(selectedDay) : ''}
            </span>
          </div>
          {selectedDay ? (
            <button
              type="button"
              className="page-schedule__day-chip"
              onClick={() => setSelectedDay(null)}
              title="Сбросить фильтр по дате"
            >
              <IconCalendar size={15} />
              {formatDate(selectedDay)}
              <IconX size={14} />
            </button>
          ) : null}
        </div>

        <div className="page-schedule__filters">
          <label className="page-schedule__filter-field page-schedule__filter-field--search">
            <span className="page-schedule__filter-label">Поиск по оборудованию</span>
            <span className="page-schedule__search">
              <span className="page-schedule__search-icon" aria-hidden="true">
                <IconSearch size={16} />
              </span>
              <Input
                className="page-schedule__search-input"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Наименование, модель, инв. №"
                aria-label="Поиск по оборудованию"
              />
            </span>
          </label>

          <label className="page-schedule__filter-field">
            <span className="page-schedule__filter-label">Статус</span>
            <Select
              value={status}
              onChange={setStatus}
              options={STATUS_OPTIONS}
              placeholder="Все статусы"
              aria-label="Фильтр по статусу"
            />
          </label>

          <label className="page-schedule__filter-field">
            <span className="page-schedule__filter-label">Вид ТО</span>
            <Select
              value={typeId}
              onChange={setTypeId}
              options={types.map((type) => ({
                value: type.id,
                label: type.id + ' · ' + type.name,
              }))}
              placeholder="Все виды ТО"
              aria-label="Фильтр по виду ТО"
            />
          </label>

          <label className="page-schedule__filter-field">
            <span className="page-schedule__filter-label">Цех</span>
            <Select
              value={workshopId}
              onChange={setWorkshopId}
              options={WORKSHOPS.map((workshop) => ({ value: workshop.id, label: workshop.label }))}
              placeholder="Все цеха"
              aria-label="Фильтр по цеху"
            />
          </label>

          <div className="page-schedule__filter-field page-schedule__filter-field--dates">
            <span className="page-schedule__filter-label">Период с / по</span>
            <div className="page-schedule__dates">
              <Input
                type="date"
                value={from}
                onChange={(event) => {
                  setFrom(event.target.value);
                  setSelectedDay(null);
                }}
                aria-label="Период с"
              />
              <span className="page-schedule__date-sep">—</span>
              <Input
                type="date"
                value={to}
                onChange={(event) => {
                  setTo(event.target.value);
                  setSelectedDay(null);
                }}
                aria-label="Период по"
              />
            </div>
          </div>

          <Button
            className="page-schedule__reset"
            variant="ghost"
            size="sm"
            icon={<IconRefresh size={15} />}
            onClick={resetFilters}
          >
            Сбросить
          </Button>
        </div>

        {scheduleQuery.error ? (
          <ErrorState message={scheduleQuery.error} onRetry={scheduleQuery.refresh} />
        ) : (
          <DataTable
            columns={columns}
            rows={rows}
            loading={scheduleQuery.loading}
            emptyText={emptyText}
            initialPageSize={25}
          />
        )}
      </section>

      <ScheduleFormModal
        open={formOpen}
        entry={editing}
        defaultDate={selectedDay ?? TODAY_DAY}
        equipment={equipment}
        types={types}
        brigades={brigades}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={deleting !== null}
        title="Удалить запись ТО?"
        message={
          <>
            <p>
              Запись по оборудованию{' '}
              <strong>{deleting?.equipmentName || deleting?.equipmentId}</strong> на{' '}
              {deleting ? formatDate(deleting.plannedDate) : '—'} будет удалена без возможности восстановления.
            </p>
            <p className="page-schedule__confirm-hint">
              Если по записи уже создана активная заявка, удаление будет заблокировано сервером.
            </p>
          </>
        }
        confirmText="Удалить"
        danger
        loading={deleteLoading}
        onConfirm={handleDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}
