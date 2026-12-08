import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Button,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
  useToast,
} from '../../../components/ui';
import { ApiError, http } from '../../../api/client';
import {
  describeApiError,
  extractFieldErrors,
  pickFieldError,
} from '../../../api/errors';
import { formatDate } from '../../../utils/format';
import type { Equipment, MaintenanceScheduleEntry, MaintenanceType } from '../../../types';
import { EquipmentPicker } from './EquipmentPicker';
import { TODAY_DAY } from './date';
import type { BrigadeRow, ScheduleRow } from './types';

interface ScheduleFormModalProps {
  open: boolean;
  entry: ScheduleRow | null;
  defaultDate: string;
  equipment: Equipment[];
  types: MaintenanceType[];
  brigades: BrigadeRow[];
  onClose: () => void;
  onSaved: () => void;
}

interface FormErrors {
  equipmentId?: string;
  maintenanceTypeId?: string;
  plannedDate?: string;
  brigadeId?: string;
  note?: string;
}

function serverFieldErrors(error: unknown): FormErrors {
  const details = extractFieldErrors(error instanceof ApiError ? error.details : undefined);
  const next: FormErrors = {};
  const take = (field: keyof FormErrors, ...names: string[]) => {
    const message = pickFieldError(details, ...names);
    if (message) next[field] = message;
  };
  take('equipmentId', 'equipmentId', 'equipment_id', 'equipment');
  take('maintenanceTypeId', 'maintenanceTypeId', 'maintenance_type_id', 'maintenanceType');
  take('plannedDate', 'plannedDate', 'planned_date');
  take('brigadeId', 'brigadeId', 'brigade_id', 'brigade');
  take('note', 'note');
  return next;
}

export function ScheduleFormModal({
  open,
  entry,
  defaultDate,
  equipment,
  types,
  brigades,
  onClose,
  onSaved,
}: ScheduleFormModalProps) {
  const toast = useToast();
  const isEdit = entry !== null;
  const [equipmentId, setEquipmentId] = useState('');
  const [maintenanceTypeId, setMaintenanceTypeId] = useState('');
  const [plannedDate, setPlannedDate] = useState(defaultDate);
  const [brigadeId, setBrigadeId] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEquipmentId(entry?.equipmentId ?? '');
    setMaintenanceTypeId(entry?.maintenanceTypeId ?? '');
    setPlannedDate(entry?.plannedDate ?? defaultDate);
    setBrigadeId(entry?.brigadeId ?? '');
    setNote(entry?.note ?? '');
    setErrors({});
    setSubmitError(null);
    setSubmitting(false);
  }, [open, entry, defaultDate]);

  const typeOptions = types
    .filter((type) => type.isActive || type.id === entry?.maintenanceTypeId)
    .map((type) => ({ value: type.id, label: type.id + ' · ' + type.name }));

  const brigadeOptions = brigades
    .filter((brigade) => brigade.isActive || brigade.id === entry?.brigadeId)
    .map((brigade) => ({
      value: brigade.id,
      label: brigade.code + ' · ' + (brigade.workshopName || brigade.specialization),
    }));

  const validate = (): boolean => {
    const next: FormErrors = {};
    if (!equipmentId) next.equipmentId = 'Выберите оборудование.';
    if (!maintenanceTypeId) next.maintenanceTypeId = 'Выберите вид ТО.';
    if (!plannedDate) {
      next.plannedDate = 'Укажите плановую дату.';
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(plannedDate)) {
      next.plannedDate = 'Некорректная дата.';
    } else if (!isEdit && plannedDate < TODAY_DAY) {
      next.plannedDate = 'Дата не может быть раньше ' + formatDate(TODAY_DAY) + '.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    if (!validate()) return;
    setSubmitting(true);
    try {
      const body = {
        equipmentId,
        maintenanceTypeId,
        plannedDate,
        brigadeId: brigadeId || undefined,
        note: note.trim() || undefined,
      };
      const response = isEdit
        ? await http.put<MaintenanceScheduleEntry>('/maintenance-schedule/' + entry.id, body)
        : await http.post<MaintenanceScheduleEntry>('/maintenance-schedule', body);
      toast.success(response.message || (isEdit ? 'Запись обновлена.' : 'Запись создана.'));
      onSaved();
      onClose();
    } catch (error) {
      const message = describeApiError(error, 'Не удалось сохранить запись.');
      setErrors((current) => ({ ...current, ...serverFieldErrors(error) }));
      setSubmitError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  const footer = (
    <>
      <Button variant="secondary" onClick={onClose} disabled={submitting}>
        Отмена
      </Button>
      <Button type="submit" form="page-schedule-form" loading={submitting}>
        {isEdit ? 'Сохранить' : 'Создать запись'}
      </Button>
    </>
  );

  return (
    <Modal
      open={open}
      onClose={submitting ? () => undefined : onClose}
      title={isEdit ? 'Редактирование записи ТО' : 'Новая запись ТО'}
      size="md"
      footer={footer}
      closeOnBackdrop={!submitting}
    >
      <form id="page-schedule-form" className="page-schedule-form" onSubmit={handleSubmit}>
        {submitError ? (
          <div className="page-schedule-form__error" role="alert">
            {submitError}
          </div>
        ) : null}

        <Field label="Оборудование" required error={errors.equipmentId} htmlFor="schedule-equipment">
          <EquipmentPicker
            id="schedule-equipment"
            value={equipmentId}
            onChange={(value) => {
              setEquipmentId(value);
              setErrors((current) => ({ ...current, equipmentId: undefined }));
            }}
            options={equipment}
            invalid={Boolean(errors.equipmentId)}
          />
        </Field>

        <div className="page-schedule-form__grid">
          <Field label="Вид ТО" required error={errors.maintenanceTypeId} htmlFor="schedule-type">
            <Select
              id="schedule-type"
              value={maintenanceTypeId}
              onChange={(value) => {
                setMaintenanceTypeId(value);
                setErrors((current) => ({ ...current, maintenanceTypeId: undefined }));
              }}
              options={typeOptions}
              placeholder="Выберите вид ТО"
              invalid={Boolean(errors.maintenanceTypeId)}
              disabled={typeOptions.length === 0}
            />
          </Field>

          <Field
            label="Плановая дата"
            required
            error={errors.plannedDate}
            hint={isEdit ? undefined : 'Не раньше ' + formatDate(TODAY_DAY)}
            htmlFor="schedule-date"
          >
            <Input
              id="schedule-date"
              type="date"
              value={plannedDate}
              min={isEdit ? undefined : TODAY_DAY}
              onChange={(event) => {
                setPlannedDate(event.target.value);
                setErrors((current) => ({ ...current, plannedDate: undefined }));
              }}
              invalid={Boolean(errors.plannedDate)}
            />
          </Field>
        </div>

        <Field
          label="Бригада"
          hint="Необязательно"
          htmlFor="schedule-brigade"
          error={errors.brigadeId}
        >
          <Select
            id="schedule-brigade"
            value={brigadeId}
            onChange={(value) => {
              setBrigadeId(value);
              setErrors((current) => ({ ...current, brigadeId: undefined }));
            }}
            options={brigadeOptions}
            placeholder="Без бригады"
            invalid={Boolean(errors.brigadeId)}
          />
        </Field>

        <Field label="Примечание" htmlFor="schedule-note" error={errors.note}>
          <Textarea
            id="schedule-note"
            rows={3}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              setErrors((current) => ({ ...current, note: undefined }));
            }}
            maxLength={500}
            placeholder="Комментарий к записи графика"
            invalid={Boolean(errors.note)}
          />
        </Field>
      </form>
    </Modal>
  );
}
