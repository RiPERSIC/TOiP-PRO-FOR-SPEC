import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { http } from '../../api/client';
import { describeApiError } from '../../api/errors';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  ErrorState,
  PriorityBadge,
  Skeleton,
  StatusBadge,
  useToast,
} from '../../components/ui';
import type { Column } from '../../components/ui';
import {
  IconCheck,
  IconChevronLeft,
  IconPlay,
  IconUsers,
  IconX,
} from '../../components/ui/icons';
import { useApiQuery } from '../../hooks/useApiQuery';
import { useAuth } from '../../store/auth';
import type { User, WorkOrder } from '../../types';
import { formatDate, formatDateTime, formatHours, formatMoney, formatNumber } from '../../utils/format';
import { AssignBrigadeModal } from './components/AssignBrigadeModal';
import { CompleteWorkOrderModal } from './components/CompleteWorkOrderModal';
import { WorkOrderTimeline } from './components/WorkOrderTimeline';
import { WorkOrderPhotos } from './components/WorkOrderPhotos';
import { OneCProcurementForm } from '../integrations/OneCProcurementForm';
import { WorkOrderTypeBadge } from './components/WorkOrderTypeBadge';
import { workshopShortName } from './components/workshops';
import type {
  BrigadeWithLoad,
  WorkOrderDetailPayload,
  WorkOrderMaterial,
} from './components/types';
import './workorders.css';

/** Карточка заявки: жизненный цикл, материалы и таймлайн. */
export default function WorkOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToast();
  const { user, hasRole } = useAuth();

  const orderPath = id ? '/work-orders/' + encodeURIComponent(id) : null;
  const detail = useApiQuery<WorkOrderDetailPayload>(orderPath);
  const brigadesQuery = useApiQuery<BrigadeWithLoad[]>(orderPath ? '/brigades' : null);
  const canListUsers = hasRole(['admin']);
  const usersQuery = useApiQuery<User[]>(canListUsers ? '/users' : null);

  const [assignOpen, setAssignOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<'start' | 'close' | 'cancel' | null>(null);

  const authors = useMemo(() => {
    const map = new Map<string, string>();
    if (detail.data?.createdBy) {
      map.set(detail.data.createdBy.id, detail.data.createdBy.fullName);
    }
    for (const brigade of brigadesQuery.data ?? []) {
      for (const member of brigade.members ?? []) {
        map.set(member.id, member.fullName);
      }
    }
    for (const account of usersQuery.data ?? []) {
      map.set(account.id, account.fullName);
    }
    return map;
  }, [detail.data?.createdBy, brigadesQuery.data, usersQuery.data]);

  if (detail.loading && !detail.data) {
    return (
      <div className="page">
        <div className="stack">
          <Skeleton h={16} w={150} />
          <Skeleton h={38} w={340} />
          <Skeleton h={22} w={240} />
          <div className="wo-detail__grid">
            <div className="stack">
              <Skeleton h={150} radius="var(--radius-md)" />
              <Skeleton h={210} radius="var(--radius-md)" />
              <Skeleton h={280} radius="var(--radius-md)" />
            </div>
            <div className="stack">
              <Skeleton h={360} radius="var(--radius-md)" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (detail.error || !detail.data) {
    const notFound = detail.errorCode === 'NOT_FOUND';
    return (
      <div className="page">
        <ErrorState
          title={notFound ? 'Заявка не найдена' : undefined}
          message={detail.error ?? 'Не удалось загрузить заявку.'}
          onRetry={notFound ? undefined : detail.refresh}
        />
        <div className="wo-error-actions">
          <Button
            variant="secondary"
            icon={<IconChevronLeft size={16} />}
            onClick={() => navigate('/work-orders')}
          >
            Назад к списку
          </Button>
        </div>
      </div>
    );
  }

  const { workOrder, timeline, materials, equipment, brigade, createdBy } = detail.data;
  const acceptedEvent = [...timeline].reverse().find(event => event.status === 'closed');
  const acceptedBy = acceptedEvent?.changedByName || (acceptedEvent ? authors.get(acceptedEvent.changedById) : undefined);

  const isArchive = workOrder.status === 'closed' || workOrder.status === 'canceled';
  const masterInScope =
    user?.role !== 'master' ||
    (Boolean(user.workshopId) && user.workshopId === workOrder.workshopId);
  const brigadeInScope =
    user?.role !== 'brigade_member' ||
    (Boolean(user.brigadeId) && user.brigadeId === workOrder.brigadeId);

  const canAssign = hasRole(['master', 'engineer', 'admin']) && masterInScope;
  const canExecute =
    hasRole(['master', 'admin', 'brigade_member']) && masterInScope && brigadeInScope;
  const canCancel = hasRole(['admin', 'engineer', 'master']) && masterInScope;
  const canClose = hasRole(['master', 'admin']) && masterInScope;

  const startWork = async () => {
    if (!id) return;
    setPendingAction('start');
    try {
      await http.post<WorkOrder>('/work-orders/' + encodeURIComponent(id) + '/start');
      toast.success(
        workOrder.status === 'awaiting_parts' ? 'Работы возобновлены' : 'Работы начаты',
      );
      detail.refresh();
    } catch (error) {
      toast.error(describeApiError(error, 'Не удалось изменить статус заявки.'));
    } finally {
      setPendingAction(null);
    }
  };

  const closeOrder = async () => {
    if (!id) return;
    setPendingAction('close');
    try {
      await http.post<WorkOrder>('/work-orders/' + encodeURIComponent(id) + '/close');
      toast.success('Заявка закрыта');
      setCloseOpen(false);
      detail.refresh();
    } catch (error) {
      toast.error(describeApiError(error, 'Не удалось закрыть заявку.'));
    } finally {
      setPendingAction(null);
    }
  };

  const cancelOrder = async () => {
    if (!id) return;
    setPendingAction('cancel');
    try {
      await http.post<WorkOrder>('/work-orders/' + encodeURIComponent(id) + '/cancel');
      toast.success('Заявка отменена');
      setCancelOpen(false);
      detail.refresh();
    } catch (error) {
      toast.error(describeApiError(error, 'Не удалось отменить заявку.'));
    } finally {
      setPendingAction(null);
    }
  };

  const materialColumns: Column<WorkOrderMaterial>[] = [
    {
      key: 'material',
      header: 'Материал',
      sortValue: (row) => row.materialName,
      render: (row) => row.materialName || row.materialId,
    },
    {
      key: 'quantity',
      header: 'Кол-во',
      align: 'right',
      sortValue: (row) => row.quantity,
      render: (row) => formatNumber(row.quantity, 2) + ' ' + row.unit,
    },
    {
      key: 'price',
      header: 'Цена',
      align: 'right',
      render: (row) => formatMoney(row.priceAtWriteOff),
    },
    {
      key: 'sum',
      header: 'Сумма',
      align: 'right',
      sortValue: (row) => row.quantity * row.priceAtWriteOff,
      render: (row) => formatMoney(row.quantity * row.priceAtWriteOff),
    },
  ];

  const materialsTotal = materials.reduce(
    (sum, row) => sum + row.quantity * row.priceAtWriteOff,
    0,
  );

  return (
    <div className="page page-workorders">
      <div className="page-head wo-detail__head">
        <div className="page-title">
          <button type="button" className="wo-back" onClick={() => navigate('/work-orders')}>
            <IconChevronLeft size={16} />
            Назад к списку
          </button>
          <div className="wo-detail__title-row">
            <h1 className="wo-detail__number">{workOrder.number}</h1>
            <StatusBadge status={workOrder.status} kind="work_order" />
            <PriorityBadge priority={workOrder.priority} />
            <WorkOrderTypeBadge type={workOrder.type} />
            {isArchive ? <Badge color="gray">Архив</Badge> : null}
          </div>
          <div className="wo-detail__subtitle">
            <span>{equipment?.name ?? workOrder.equipmentId}</span>
            {equipment ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{equipment.model}</span>
                <span aria-hidden="true">·</span>
                <span>{workshopShortName(equipment.workshopId)}</span>
              </>
            ) : null}
          </div>
        </div>

        <div className="wo-actions">
          {workOrder.status === 'created' && canAssign ? (
            <Button icon={<IconUsers size={16} />} onClick={() => setAssignOpen(true)}>
              Назначить бригаду
            </Button>
          ) : null}

          {workOrder.status === 'assigned' ? (
            <>
              {canExecute ? (
                <Button
                  icon={<IconPlay size={16} />}
                  loading={pendingAction === 'start'}
                  onClick={startWork}
                >
                  Начать работы
                </Button>
              ) : null}
              {canCancel ? (
                <Button
                  variant="danger"
                  icon={<IconX size={16} />}
                  onClick={() => setCancelOpen(true)}
                >
                  Отменить
                </Button>
              ) : null}
            </>
          ) : null}

          {workOrder.status === 'in_progress' && canExecute ? (
            <Button icon={<IconCheck size={16} />} onClick={() => setCompleteOpen(true)}>
              Завершить
            </Button>
          ) : null}

          {workOrder.status === 'awaiting_parts' && canExecute ? (
            <Button
              icon={<IconPlay size={16} />}
              loading={pendingAction === 'start'}
              onClick={startWork}
            >
              Возобновить
            </Button>
          ) : null}

          {workOrder.status === 'completed' && canClose ? (
            <Button icon={<IconCheck size={16} />} onClick={() => setCloseOpen(true)}>
              Закрыть заявку
            </Button>
          ) : null}
        </div>
      </div>

      <div className="wo-detail__grid">
        <div className="stack">
          {hasRole(['admin','engineer','master']) && !['closed','canceled'].includes(workOrder.status) && <OneCProcurementForm orderId={workOrder.id} />}

          <Card title="Описание">
            <p className="wo-text">{workOrder.description}</p>
          </Card>

          {workOrder.reason ? (
            <Card title="Причина">
              <p className="wo-text">{workOrder.reason}</p>
            </Card>
          ) : null}

          {workOrder.completionReport ? (
            <Card title="Отчёт о работах">
              <p className="wo-text">{workOrder.completionReport}</p>
            </Card>
          ) : null}

          <Card
            title="Материалы"
            subtitle={materials.length > 0 ? 'Списано позиций: ' + materials.length : undefined}
            padded={false}
          >
            <DataTable<WorkOrderMaterial>
              columns={materialColumns}
              rows={materials}
              emptyText="Материалы по заявке не списывались"
              initialPageSize={25}
              rowKey={(row) => row.id}
              footer={
                materials.length > 0 ? (
                  <div className="wo-materials-total">
                    Итого:
                    <strong>{formatMoney(materialsTotal)}</strong>
                  </div>
                ) : undefined
              }
            />
          </Card>

          <Card title="История статусов" subtitle="Создание заявки и все переходы">
            <WorkOrderTimeline
              events={timeline}
              authorName={(userId) => authors.get(userId) ?? userId}
            />
          </Card>
          <WorkOrderPhotos orderId={workOrder.id} />
        </div>

        <aside className="stack">
          <Card title="Информация о заявке">
            <dl className="wo-info">
              <div className="wo-info__row">
                <dt>Оборудование</dt>
                <dd>
                  {equipment ? (
                    <>
                      <Link to={'/equipment/' + encodeURIComponent(equipment.id)}>
                        {equipment.name}
                      </Link>
                      <span className="wo-info__sub">
                        {equipment.model} · {workshopShortName(equipment.workshopId)}
                      </span>
                    </>
                  ) : (
                    <span className="faint">—</span>
                  )}
                </dd>
              </div>
              <div className="wo-info__row">
                <dt>Бригада</dt>
                <dd>
                  {brigade ? (
                    <>
                      <strong>{brigade.code}</strong>
                      <span className="wo-info__sub">{brigade.specialization}</span>
                    </>
                  ) : (
                    <span className="faint">Не назначена</span>
                  )}
                </dd>
              </div>
              <div className="wo-info__row">
                <dt>Создатель</dt>
                <dd>
                  {createdBy ? (
                    <>
                      {createdBy.fullName}
                      <span className="wo-info__sub">{createdBy.position}</span>
                    </>
                  ) : (
                    <span className="faint">—</span>
                  )}
                </dd>
              </div>
              <div className="wo-info__row">
                <dt>Принял работу</dt>
                <dd>{workOrder.status === 'closed' ? acceptedBy || 'Сотрудник не указан' : 'Ещё не принята'}</dd>
              </div>
              <div className="wo-info__row">
                <dt>Создана</dt>
                <dd>{formatDateTime(workOrder.createdAt)}</dd>
              </div>
              <div className="wo-info__row">
                <dt>План. начало</dt>
                <dd>{formatDate(workOrder.plannedStart)}</dd>
              </div>
              <div className="wo-info__row">
                <dt>План. окончание</dt>
                <dd>{formatDate(workOrder.plannedEnd)}</dd>
              </div>
              <div className="wo-info__row">
                <dt>Факт. начало</dt>
                <dd>{formatDateTime(workOrder.actualStart)}</dd>
              </div>
              <div className="wo-info__row">
                <dt>Факт. окончание</dt>
                <dd>{formatDateTime(workOrder.actualEnd)}</dd>
              </div>
              <div className="wo-info__row">
                <dt>Простой</dt>
                <dd>{formatHours(workOrder.downtimeHours)}</dd>
              </div>
            </dl>
          </Card>
        </aside>
      </div>

      <AssignBrigadeModal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        workOrderId={workOrder.id}
        workOrderNumber={workOrder.number}
        currentBrigadeId={workOrder.brigadeId}
        brigades={brigadesQuery.data ?? []}
        loading={brigadesQuery.loading}
        error={brigadesQuery.error}
        onRetry={brigadesQuery.refresh}
        onAssigned={() => detail.refresh()}
      />

      <CompleteWorkOrderModal
        open={completeOpen}
        onClose={() => setCompleteOpen(false)}
        workOrderId={workOrder.id}
        workOrderNumber={workOrder.number}
        onCompleted={() => detail.refresh()}
      />

      <ConfirmDialog
        open={cancelOpen}
        title="Отменить заявку"
        message={
          <>
            Отменить заявку <strong>{workOrder.number}</strong>? Действие необратимо.
          </>
        }
        confirmText="Отменить заявку"
        danger
        loading={pendingAction === 'cancel'}
        onConfirm={cancelOrder}
        onCancel={() => {
          if (pendingAction === null) setCancelOpen(false);
        }}
      />

      <ConfirmDialog
        open={closeOpen}
        title="Закрыть заявку"
        message={
          <>
            Закрыть заявку <strong>{workOrder.number}</strong>? После закрытия изменения
            будут недоступны.
          </>
        }
        confirmText="Закрыть заявку"
        loading={pendingAction === 'close'}
        onConfirm={closeOrder}
        onCancel={() => {
          if (pendingAction === null) setCloseOpen(false);
        }}
      />
    </div>
  );
}
