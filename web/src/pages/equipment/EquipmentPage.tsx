import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Card,
  DataTable,
  ErrorState,
  Field,
  ImportModal,
  Input,
  Select,
  Skeleton,
  StatusBadge,
} from '../../components/ui';
import type { Column } from '../../components/ui';
import { IconRefresh, IconUpload } from '../../components/ui/icons';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useAuth } from '../../store/auth';
import { EQUIPMENT_STATUS_LABELS } from '../../types';
import type {
  Equipment,
  EquipmentStatus,
  EquipmentStatusSlice,
  Paginated,
} from '../../types';
import { formatDate, formatNumber } from '../../utils/format';
import { WORKSHOPS, workshopShortName } from '../workorders/components/workshops';
import { StatusSummaryCards } from './components/StatusSummaryCards';
import './equipment.css';

const STATUS_OPTIONS = (Object.keys(EQUIPMENT_STATUS_LABELS) as EquipmentStatus[]).map((value) => ({
  value,
  label: EQUIPMENT_STATUS_LABELS[value],
}));

const WORKSHOP_OPTIONS = WORKSHOPS.map((workshop) => ({
  value: workshop.id,
  label: workshop.shortName,
}));

function timestamp(value?: string): number {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** Реестр оборудования: статусные карточки, фильтры и клиентская пагинация. */
export default function EquipmentPage() {
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const canImport = hasRole(['admin', 'engineer']);

  const [search, setSearch] = useState('');
  const [workshopId, setWorkshopId] = useState('');
  const [status, setStatus] = useState<EquipmentStatus | ''>('');
  const [importOpen, setImportOpen] = useState(false);

  const summaryQuery = useApiQuery<EquipmentStatusSlice[]>('/equipment/status-summary');
  const listQuery = useApiQuery<Paginated<Equipment>>('/equipment', {
    query: { page: 1, pageSize: 200 },
  });

  const rows = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    return (listQuery.data?.items ?? []).filter((item) => {
      if (status && item.status !== status) return false;
      if (workshopId && item.workshopId !== workshopId) return false;
      if (!normalized) return true;
      return (item.inventoryNumber + ' ' + item.name + ' ' + item.model)
        .toLowerCase()
        .includes(normalized);
    });
  }, [listQuery.data, search, status, workshopId]);

  const total = listQuery.data?.total ?? 0;

  const openCard = (equipment: Equipment) => {
    navigate('/equipment/' + encodeURIComponent(equipment.id));
  };

  const resetFilters = () => {
    setSearch('');
    setWorkshopId('');
    setStatus('');
  };

  const columns: Column<Equipment>[] = [
    {
      key: 'inventoryNumber',
      header: 'Инв. №',
      width: 84,
      sortValue: (row) => row.inventoryNumber,
      render: (row) => <span className="eq-inv">{row.inventoryNumber}</span>,
    },
    {
      key: 'name',
      header: 'Наименование',
      sortValue: (row) => row.name,
      render: (row) => (
        <div className="eq-name">
          <span className="eq-name__main">{row.name}</span>
          {row.location ? <span className="eq-name__sub">{row.location}</span> : null}
        </div>
      ),
    },
    {
      key: 'model',
      header: 'Модель',
      width: 96,
      sortValue: (row) => row.model,
      render: (row) => <span className="eq-model">{row.model}</span>,
    },
    {
      key: 'workshop',
      header: 'Цех',
      width: 76,
      sortValue: (row) => workshopShortName(row.workshopId),
      render: (row) => workshopShortName(row.workshopId),
    },
    {
      key: 'status',
      header: 'Статус',
      width: 120,
      sortValue: (row) => EQUIPMENT_STATUS_LABELS[row.status],
      render: (row) => <StatusBadge status={row.status} kind="equipment" />,
    },
    {
      key: 'commissioningDate',
      header: 'Дата ввода',
      width: 104,
      align: 'right',
      sortValue: (row) => timestamp(row.commissioningDate),
      render: (row) => formatDate(row.commissioningDate),
    },
  ];

  return (
    <div className="page page-equipment">
      <div className="page-head">
        <div className="page-title">
          <h1>Оборудование</h1>
          <span className="subtitle">Паспортный учёт и состояние оборудования цехов</span>
        </div>
        <div className="eq-actions">
          <span className="eq-count">
            {listQuery.loading && !listQuery.data ? (
              <Skeleton w={110} h={14} />
            ) : listQuery.error ? (
              <span className="faint">—</span>
            ) : (
              <>
                Найдено: <strong>{formatNumber(rows.length)}</strong>
                {rows.length !== total ? (
                  <span className="eq-count__total"> из {formatNumber(total)}</span>
                ) : null}
              </>
            )}
          </span>
          {canImport ? (
            <Button
              variant="secondary"
              icon={<IconUpload size={16} />}
              onClick={() => setImportOpen(true)}
            >
              Импорт
            </Button>
          ) : null}
        </div>
      </div>

      <StatusSummaryCards
        summary={summaryQuery.data ?? undefined}
        loading={summaryQuery.loading}
        error={summaryQuery.error}
        activeStatus={status}
        onSelect={(next) => setStatus((current) => (current === next ? '' : next))}
        onRetry={summaryQuery.refresh}
      />

      <Card className="eq-filters-card">
        <div className="eq-filters">
          <Field label="Поиск" htmlFor="eq-filter-search" className="eq-filters__search">
            <Input
              id="eq-filter-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Номер, название, модель"
            />
          </Field>
          <Field label="Цех" htmlFor="eq-filter-workshop">
            <Select
              id="eq-filter-workshop"
              value={workshopId}
              onChange={setWorkshopId}
              options={WORKSHOP_OPTIONS}
              placeholder="Все цеха"
            />
          </Field>
          <Field label="Статус" htmlFor="eq-filter-status">
            <Select
              id="eq-filter-status"
              value={status}
              onChange={(value) => setStatus(value as EquipmentStatus | '')}
              options={STATUS_OPTIONS}
              placeholder="Все статусы"
            />
          </Field>
          <div className="eq-filters__actions">
            <Button variant="secondary" icon={<IconRefresh size={15} />} onClick={resetFilters}>
              Сбросить
            </Button>
          </div>
        </div>
      </Card>

      {listQuery.error ? (
        <ErrorState message={listQuery.error} onRetry={listQuery.refresh} />
      ) : (
        <DataTable<Equipment>
          columns={columns}
          rows={rows}
          loading={listQuery.loading}
          emptyText="По выбранным фильтрам оборудование не найдено"
          onRowClick={openCard}
          rowKey={(row) => row.id}
          rowClassName={(row) => (row.status === 'decommissioned' ? 'eq-row--muted' : '')}
          initialPageSize={25}
          pageSizeOptions={[25, 50, 100]}
        />
      )}

      <ImportModal
        open={importOpen}
        entity="equipment"
        onClose={() => setImportOpen(false)}
        onImported={() => {
          listQuery.refresh();
          summaryQuery.refresh();
        }}
      />
    </div>
  );
}
