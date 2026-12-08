import { useEffect, useMemo, useState } from 'react';
import { ApiError, http } from '../../../api/client';
import {
  describeApiError,
  extractFieldErrors,
  pickFieldError,
} from '../../../api/errors';
import {
  Button,
  Field,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from '../../../components/ui';
import { IconPlus } from '../../../components/ui';
import { useApiQuery } from '../../../hooks/useApiQuery';
import { useAuth } from '../../../store/auth';
import { PRIORITY_LABELS, WORK_ORDER_TYPE_LABELS } from '../../../types';
import type {
  Equipment,
  Paginated,
  Priority,
  WorkOrder,
  WorkOrderType,
} from '../../../types';
import { workshopShortName } from './workshops';
import type { BrigadeWithLoad } from './types';
import '../workorders.css';

export interface CreateWorkOrderModalProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (workOrder: WorkOrder) => void;
  /** Предзаполненное оборудование (открытие из карточки оборудования). */
  presetEquipmentId?: string;
}

interface FormErrors {
  equipmentId?: string;
  type?: string;
  priority?: string;
  description?: string;
  reason?: string;
  brigadeId?: string;
  plannedStart?: string;
  plannedEnd?: string;
}

function serverFieldErrors(error: unknown): FormErrors {
  const details = extractFieldErrors(error instanceof ApiError ? error.details : undefined);
  const next: FormErrors = {};
  const take = (field: keyof FormErrors, ...names: string[]) => {
    const message = pickFieldError(details, ...names);
    if (message) next[field] = message;
  };
  take('equipmentId', 'equipmentId', 'equipment_id', 'equipment');
  take('type', 'type');
  take('priority', 'priority');
  take('description', 'description');
  take('reason', 'reason');
  take('brigadeId', 'brigadeId', 'brigade_id', 'brigade');
  take('plannedStart', 'plannedStart', 'planned_start');
  take('plannedEnd', 'plannedEnd', 'planned_end');
  return next;
}

/**
 * Поля plannedStart/plannedEnd в API — это ISO 8601 со смещением зоны.
 * <input type="date"> отдаёт YYYY-MM-DD, поэтому дополняем дату временем
 * по Москве: начало плана — 00:00, окончание — конец выбранного дня.
 */
function toPlannedInstant(value: string, endOfDay = false): string | undefined {
  if (!value) return undefined;
  return value + (endOfDay ? 'T23:59:59' : 'T00:00:00') + '+03:00';
}

const TYPE_OPTIONS = (Object.keys(WORK_ORDER_TYPE_LABELS) as WorkOrderType[]).map((value) => ({
  value,
  label: WORK_ORDER_TYPE_LABELS[value],
}));

const PRIORITY_OPTIONS = (Object.keys(PRIORITY_LABELS) as Priority[]).map((value) => ({
  value,
  label: PRIORITY_LABELS[value],
}));

function brigadeLoad(brigade: BrigadeWithLoad): number {
  return brigade.loadPct ?? Math.min(100, Math.round((brigade.activeOrders / 5) * 100));
}

/** Модальное окно создания заявки. Используется в реестре и в карточке оборудования. */
export function CreateWorkOrderModal({
  open,
  onClose,
  onCreated,
  presetEquipmentId,
}: CreateWorkOrderModalProps) {
  const toast = useToast();
  const { user } = useAuth();
  const masterWorkshopId = user?.role === 'master' ? user.workshopId : undefined;

  const equipmentQuery = useApiQuery<Paginated<Equipment>>(open ? '/equipment' : null, {
    query: { page: 1, pageSize: 100, workshopId: masterWorkshopId },
  });
  const brigadesQuery = useApiQuery<BrigadeWithLoad[]>(open ? '/brigades' : null);

  const [equipmentId, setEquipmentId] = useState('');
  const [equipmentSearch, setEquipmentSearch] = useState('');
  const [type, setType] = useState<WorkOrderType>('planned');
  const [priority, setPriority] = useState<Priority>('medium');
  const [description, setDescription] = useState('');
  const [reason, setReason] = useState('');
  const [brigadeId, setBrigadeId] = useState('');
  const [plannedStart, setPlannedStart] = useState('');
  const [plannedEnd, setPlannedEnd] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEquipmentId(presetEquipmentId ?? '');
    setEquipmentSearch('');
    setType('planned');
    setPriority('medium');
    setDescription('');
    setReason('');
    setBrigadeId('');
    setPlannedStart('');
    setPlannedEnd('');
    setErrors({});
    setSubmitError(null);
    setSaving(false);
  }, [open, presetEquipmentId]);

  const equipmentList = equipmentQuery.data?.items ?? [];

  const selectedEquipment = useMemo(
    () => equipmentList.find((item) => item.id === equipmentId),
    [equipmentList, equipmentId],
  );

  const filteredEquipment = useMemo(() => {
    const normalized = equipmentSearch.trim().toLowerCase();
    if (!normalized) return equipmentList;
    return equipmentList.filter((item) =>
      (item.inventoryNumber + ' ' + item.name + ' ' + item.model).toLowerCase().includes(normalized),
    );
  }, [equipmentList, equipmentSearch]);

  const equipmentOptions = useMemo(() => {
    const list = filteredEquipment.slice();
    if (selectedEquipment && !list.some((item) => item.id === selectedEquipment.id)) {
      list.unshift(selectedEquipment);
    }
    return list.map((item) => ({
      value: item.id,
      label: item.inventoryNumber + ' · ' + item.name + ' ' + item.model,
    }));
  }, [filteredEquipment, selectedEquipment]);

  const brigadeOptions = useMemo(
    () =>
      (brigadesQuery.data ?? [])
        .filter((brigade) => brigade.isActive)
        .map((brigade) => ({
          value: brigade.id,
          label:
            brigade.code +
            ' · ' +
            brigade.specialization +
            ' · загрузка ' +
            brigadeLoad(brigade) +
            '%',
        })),
    [brigadesQuery.data],
  );

  const handleSubmit = async () => {
    const nextErrors: FormErrors = {};
    if (!equipmentId) nextErrors.equipmentId = 'Выберите оборудование.';
    if (description.trim().length < 10) {
      nextErrors.description = 'Опишите проблему: минимум 10 символов.';
    }
    if (plannedStart && plannedEnd && plannedEnd < plannedStart) {
      nextErrors.plannedEnd = 'Дата окончания не может быть раньше даты начала.';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setSubmitError(null);
    try {
      const response = await http.post<WorkOrder>('/work-orders', {
        equipmentId,
        type,
        priority,
        description: description.trim(),
        reason: reason.trim() || undefined,
        brigadeId: brigadeId || undefined,
        plannedStart: toPlannedInstant(plannedStart),
        plannedEnd: toPlannedInstant(plannedEnd, true),
      });
      const created = response.data;
      if (!created) throw new Error(response.message || 'Заявка не создана.');
      toast.success('Заявка ' + created.number + ' создана');
      onCreated?.(created);
      onClose();
    } catch (error) {
      const message = describeApiError(
        error,
        'Не удалось создать заявку. Попробуйте ещё раз.',
      );
      setErrors((current) => ({ ...current, ...serverFieldErrors(error) }));
      setSubmitError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Создать заявку"
      size="lg"
      onClose={saving ? () => undefined : onClose}
      closeOnBackdrop={!saving}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button
            icon={<IconPlus size={16} />}
            onClick={handleSubmit}
            loading={saving}
            disabled={equipmentQuery.loading}
          >
            Создать заявку
          </Button>
        </>
      }
    >
      <div className="wo-create">
        {equipmentQuery.error ? (
          <div className="wo-create__alert" role="alert">
            {equipmentQuery.error}
          </div>
        ) : null}

        {submitError ? (
          <div className="wo-create__alert" role="alert">
            {submitError}
          </div>
        ) : null}

        <div className="wo-create__grid">
          <Field
            label="Оборудование"
            required
            htmlFor="wo-create-equipment"
            error={errors.equipmentId}
            hint={
              selectedEquipment
                ? selectedEquipment.name +
                  ' · ' +
                  selectedEquipment.model +
                  ' · ' +
                  workshopShortName(selectedEquipment.workshopId)
                : 'Начните вводить инвентарный №, наименование или модель.'
            }
            className="wo-create__full"
          >
            {equipmentQuery.loading ? (
              <Skeleton h={38} radius="var(--radius-sm)" />
            ) : (
              <div className="wo-create__equipment">
                <Input
                  value={equipmentSearch}
                  onChange={(event) => setEquipmentSearch(event.target.value)}
                  placeholder="Поиск оборудования…"
                  aria-label="Поиск оборудования"
                />
                <Select
                  id="wo-create-equipment"
                  value={equipmentId}
                  onChange={(value) => {
                    setEquipmentId(value);
                    setErrors((current) => ({ ...current, equipmentId: undefined }));
                  }}
                  options={equipmentOptions}
                  placeholder={
                    equipmentOptions.length > 0
                      ? 'Выберите оборудование'
                      : 'Нет доступного оборудования'
                  }
                  invalid={Boolean(errors.equipmentId)}
                />
              </div>
            )}
          </Field>

          <Field label="Тип" htmlFor="wo-create-type" error={errors.type}>
            <Select
              id="wo-create-type"
              value={type}
              onChange={(value) => {
                setType(value as WorkOrderType);
                setErrors((current) => ({ ...current, type: undefined }));
              }}
              options={TYPE_OPTIONS}
              invalid={Boolean(errors.type)}
            />
          </Field>

          <Field label="Приоритет" htmlFor="wo-create-priority" error={errors.priority}>
            <Select
              id="wo-create-priority"
              value={priority}
              onChange={(value) => {
                setPriority(value as Priority);
                setErrors((current) => ({ ...current, priority: undefined }));
              }}
              options={PRIORITY_OPTIONS}
              invalid={Boolean(errors.priority)}
            />
          </Field>

          <Field
            label="Бригада"
            htmlFor="wo-create-brigade"
            hint="Необязательно — можно назначить позже."
            error={errors.brigadeId}
          >
            {brigadesQuery.loading ? (
              <Skeleton h={38} radius="var(--radius-sm)" />
            ) : (
              <Select
                id="wo-create-brigade"
                value={brigadeId}
                onChange={(value) => {
                  setBrigadeId(value);
                  setErrors((current) => ({ ...current, brigadeId: undefined }));
                }}
                options={brigadeOptions}
                placeholder="Без бригады"
                invalid={Boolean(errors.brigadeId)}
              />
            )}
          </Field>

          <Field label="Плановая дата начала" htmlFor="wo-create-start" error={errors.plannedStart}>
            <Input
              id="wo-create-start"
              type="date"
              value={plannedStart}
              onChange={(event) => {
                setPlannedStart(event.target.value);
                setErrors((current) => ({ ...current, plannedStart: undefined }));
              }}
              invalid={Boolean(errors.plannedStart)}
            />
          </Field>

          <Field
            label="Плановая дата окончания"
            htmlFor="wo-create-end"
            error={errors.plannedEnd}
          >
            <Input
              id="wo-create-end"
              type="date"
              value={plannedEnd}
              min={plannedStart || undefined}
              onChange={(event) => {
                setPlannedEnd(event.target.value);
                setErrors((current) => ({ ...current, plannedEnd: undefined }));
              }}
              invalid={Boolean(errors.plannedEnd)}
            />
          </Field>

          <Field
            label="Описание"
            required
            htmlFor="wo-create-description"
            error={errors.description}
            className="wo-create__full"
          >
            <Textarea
              id="wo-create-description"
              rows={4}
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                setErrors((current) => ({ ...current, description: undefined }));
              }}
              placeholder="Что случилось, какие узлы требуют внимания…"
              invalid={Boolean(errors.description)}
            />
          </Field>

          <Field
            label="Причина"
            htmlFor="wo-create-reason"
            className="wo-create__full"
            error={errors.reason}
          >
            <Textarea
              id="wo-create-reason"
              rows={2}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                setErrors((current) => ({ ...current, reason: undefined }));
              }}
              placeholder="Причина обращения: износ, авария, график ТО…"
              invalid={Boolean(errors.reason)}
            />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
