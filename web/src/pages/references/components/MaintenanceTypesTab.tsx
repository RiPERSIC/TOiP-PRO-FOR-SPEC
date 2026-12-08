import { useState } from 'react';
import { ApiError, http } from '../../../api/client';
import { describeApiError } from '../../../api/errors';
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  ErrorState,
  useToast,
} from '../../../components/ui';
import type { Column } from '../../../components/ui';
import { IconPencil, IconPlus } from '../../../components/ui/icons';
import { useApiQuery } from '../../../hooks/useApiQuery';
import type { MaintenanceType } from '../../../types';
import { formatHours, formatNumber } from '../../../utils/format';
import { MaintenanceTypeFormModal } from './MaintenanceTypeFormModal';

interface MaintenanceTypesTabProps {
  canEdit: boolean;
}

/** Вкладка «Виды ТО»: таблица справочника и управление активностью. */
export function MaintenanceTypesTab({ canEdit }: MaintenanceTypesTabProps) {
  const toast = useToast();
  const { data, loading, error, refresh } = useApiQuery<MaintenanceType[]>('/maintenance-types');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MaintenanceType | null>(null);
  const [confirming, setConfirming] = useState<MaintenanceType | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (item: MaintenanceType) => {
    setEditing(item);
    setFormOpen(true);
  };

  const setActive = async (item: MaintenanceType, isActive: boolean): Promise<boolean> => {
    setBusyId(item.id);
    try {
      const response = await http.put<MaintenanceType>(
        '/maintenance-types/' + encodeURIComponent(item.id),
        { isActive },
      );
      if (!response.success) {
        throw new ApiError(response.message || 'Не удалось изменить вид ТО.', 400, response.error_code);
      }
      toast.success(response.message || (isActive ? 'Вид ТО активирован.' : 'Вид ТО деактивирован.'));
      refresh();
      return true;
    } catch (caught) {
      toast.error(describeApiError(caught, 'Не удалось изменить вид ТО.'));
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleDeactivate = async () => {
    if (!confirming) return;
    const success = await setActive(confirming, false);
    if (success) setConfirming(null);
  };

  const columns: Column<MaintenanceType>[] = [
    {
      key: 'code',
      header: 'Код',
      width: 110,
      sortValue: (row) => row.id,
      render: (row) => <span className="ref-code">{row.id}</span>,
    },
    {
      key: 'name',
      header: 'Наименование',
      sortValue: (row) => row.name,
      render: (row) => (
        <div className="ref-name-cell">
          <span className="ref-name-cell__title">{row.name}</span>
          {row.description ? <span className="ref-name-cell__sub">{row.description}</span> : null}
        </div>
      ),
    },
    {
      key: 'periodicity',
      header: 'Периодичность',
      width: 140,
      align: 'right',
      sortValue: (row) => row.periodicityDays,
      render: (row) =>
        row.periodicityDays === 0 ? (
          <span className="faint">По факту</span>
        ) : (
          <span>{formatNumber(row.periodicityDays)} дн.</span>
        ),
    },
    {
      key: 'duration',
      header: 'Длительность',
      width: 130,
      align: 'right',
      sortValue: (row) => row.durationHours,
      render: (row) => formatHours(row.durationHours),
    },
    {
      key: 'requiresStop',
      header: 'Остановка',
      width: 120,
      align: 'center',
      sortValue: (row) => (row.requiresStop ? 1 : 0),
      render: (row) =>
        row.requiresStop ? (
          <Badge color="amber">Требуется</Badge>
        ) : (
          <span className="faint">Не требуется</span>
        ),
    },
    {
      key: 'isActive',
      header: 'Активен',
      width: 110,
      sortValue: (row) => (row.isActive ? 1 : 0),
      render: (row) =>
        row.isActive ? <Badge color="green">Активен</Badge> : <Badge color="gray">Неактивен</Badge>,
    },
  ];

  if (canEdit) {
    columns.push({
      key: 'actions',
      header: 'Действия',
      width: 280,
      align: 'right',
      render: (row) => (
        <div className="ref-actions">
          <Button
            variant="ghost"
            size="sm"
            icon={<IconPencil size={14} />}
            onClick={() => openEdit(row)}
          >
            Изменить
          </Button>
          {row.isActive ? (
            <Button
              variant="ghost"
              size="sm"
              className="ref-action-danger"
              loading={busyId === row.id}
              onClick={() => setConfirming(row)}
            >
              Деактивировать
            </Button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              loading={busyId === row.id}
              onClick={() => void setActive(row, true)}
            >
              Активировать
            </Button>
          )}
        </div>
      ),
    });
  }

  const total = data?.length ?? 0;
  const activeCount = data?.filter((item) => item.isActive).length ?? 0;

  return (
    <div className="ref-tab">
      <div className="ref-tab-head">
        <div>
          <h2 className="ref-tab-title">Виды технического обслуживания</h2>
          <p className="ref-tab-subtitle">
            {loading && !data
              ? 'Загрузка справочника…'
              : formatNumber(total) +
                ' видов · активных ' +
                formatNumber(activeCount) +
                ' · периодичность и нормативы длительности'}
          </p>
        </div>
        {canEdit ? (
          <Button icon={<IconPlus size={16} />} onClick={openCreate}>
            Добавить вид ТО
          </Button>
        ) : null}
      </div>

      {error ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <DataTable<MaintenanceType>
          columns={columns}
          rows={data ?? []}
          loading={loading}
          emptyText="Справочник видов ТО пуст"
          searchable
          searchPlaceholder="Поиск по коду, наименованию или описанию"
          rowKey={(row) => row.id}
          rowClassName={(row) => (row.isActive ? '' : 'ref-row--inactive')}
        />
      )}

      <MaintenanceTypeFormModal
        open={formOpen}
        item={editing}
        onClose={() => setFormOpen(false)}
        onSaved={refresh}
      />

      <ConfirmDialog
        open={confirming !== null}
        title="Деактивировать вид ТО?"
        message={
          confirming ? (
            <>
              Вид ТО <strong>«{confirming.name}»</strong> будет деактивирован и станет недоступен
              для планирования. Если по нему есть активные записи графика, сервер отклонит
              операцию.
            </>
          ) : (
            ''
          )
        }
        confirmText="Деактивировать"
        danger
        loading={confirming !== null && busyId === confirming.id}
        onConfirm={() => void handleDeactivate()}
        onCancel={() => setConfirming(null)}
      />
    </div>
  );
}
