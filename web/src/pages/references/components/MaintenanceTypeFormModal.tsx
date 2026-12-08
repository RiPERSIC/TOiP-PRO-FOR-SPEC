import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, http } from '../../../api/client';
import {
  describeApiError,
  extractFieldErrors,
  pickFieldError,
} from '../../../api/errors';
import {
  Button,
  Checkbox,
  Field,
  Input,
  Modal,
  Textarea,
  useToast,
} from '../../../components/ui';
import type { MaintenanceType } from '../../../types';

interface MaintenanceTypeFormModalProps {
  open: boolean;
  item: MaintenanceType | null;
  onClose: () => void;
  onSaved: () => void;
}

interface FormErrors {
  code?: string;
  name?: string;
  description?: string;
  periodicityDays?: string;
  durationHours?: string;
  requiresStop?: string;
}

function serverFieldErrors(error: unknown): FormErrors {
  const details = extractFieldErrors(error instanceof ApiError ? error.details : undefined);
  const next: FormErrors = {};
  const take = (field: keyof FormErrors, ...names: string[]) => {
    const message = pickFieldError(details, ...names);
    if (message) next[field] = message;
  };
  take('code', 'code');
  take('name', 'name');
  take('description', 'description');
  take('periodicityDays', 'periodicityDays', 'periodicity_days', 'periodDays');
  take('durationHours', 'durationHours', 'duration_hours');
  take('requiresStop', 'requiresStop', 'requires_stop');
  return next;
}

/** Модал создания и редактирования вида ТО. */
export function MaintenanceTypeFormModal({
  open,
  item,
  onClose,
  onSaved,
}: MaintenanceTypeFormModalProps) {
  const toast = useToast();
  const isEdit = item !== null;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [periodicityDays, setPeriodicityDays] = useState('0');
  const [durationHours, setDurationHours] = useState('1');
  const [requiresStop, setRequiresStop] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(item?.name ?? '');
    setDescription(item?.description ?? '');
    setPeriodicityDays(String(item?.periodicityDays ?? 0));
    setDurationHours(String(item?.durationHours ?? 1));
    setRequiresStop(item?.requiresStop ?? false);
    setErrors({});
    setSubmitError(null);
    setSaving(false);
  }, [open, item]);

  const validate = (): boolean => {
    const next: FormErrors = {};
    if (!name.trim()) next.name = 'Укажите наименование вида ТО.';

    const periodicity = Number(periodicityDays);
    if (periodicityDays.trim() === '' || !Number.isFinite(periodicity) || periodicity < 0) {
      next.periodicityDays = 'Периодичность — целое число дней (0 — по факту).';
    } else if (!Number.isInteger(periodicity)) {
      next.periodicityDays = 'Периодичность указывается целым числом дней.';
    }

    const duration = Number(durationHours);
    if (durationHours.trim() === '' || !Number.isFinite(duration) || duration <= 0) {
      next.durationHours = 'Длительность должна быть больше нуля.';
    }

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    if (!validate()) return;

    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        description: description.trim(),
        periodicityDays: Number(periodicityDays),
        durationHours: Number(durationHours),
        requiresStop,
      };
      const response = isEdit
        ? await http.put<MaintenanceType>('/maintenance-types/' + encodeURIComponent(item.id), body)
        : await http.post<MaintenanceType>('/maintenance-types', body);
      if (!response.success) {
        throw new ApiError(response.message || 'Не удалось сохранить вид ТО.', 400, response.error_code);
      }
      toast.success(response.message || (isEdit ? 'Вид ТО обновлён.' : 'Вид ТО создан.'));
      onSaved();
      onClose();
    } catch (error) {
      const message = describeApiError(error, 'Не удалось сохранить вид ТО.');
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
      onClose={saving ? () => undefined : onClose}
      title={isEdit ? 'Редактирование вида ТО' : 'Новый вид ТО'}
      size="md"
      closeOnBackdrop={!saving}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button type="submit" form="maintenance-type-form" loading={saving}>
            {isEdit ? 'Сохранить' : 'Создать вид ТО'}
          </Button>
        </>
      }
    >
      <form id="maintenance-type-form" className="ref-form" onSubmit={handleSubmit} noValidate>
        <div className="ref-form__grid">
          <Field
            label="Код"
            htmlFor="maintenance-type-code"
            hint={isEdit ? undefined : 'Присваивается автоматически'}
            error={errors.code}
          >
            <Input
              id="maintenance-type-code"
              value={item?.id ?? ''}
              placeholder="TO-…"
              disabled
              readOnly
              invalid={Boolean(errors.code)}
            />
          </Field>
          <Field label="Наименование" htmlFor="maintenance-type-name" required error={errors.name}>
            <Input
              id="maintenance-type-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Например, Ежемесячное ТО"
              invalid={Boolean(errors.name)}
              autoFocus
            />
          </Field>

          <Field
            label="Периодичность, дней"
            htmlFor="maintenance-type-periodicity"
            required
            error={errors.periodicityDays}
            hint="0 — обслуживание по факту (ремонт)"
          >
            <Input
              id="maintenance-type-periodicity"
              type="number"
              min={0}
              step={1}
              value={periodicityDays}
              onChange={(event) => setPeriodicityDays(event.target.value)}
              invalid={Boolean(errors.periodicityDays)}
            />
          </Field>
          <Field
            label="Длительность, ч"
            htmlFor="maintenance-type-duration"
            required
            error={errors.durationHours}
          >
            <Input
              id="maintenance-type-duration"
              type="number"
              min={0.5}
              step={0.5}
              value={durationHours}
              onChange={(event) => setDurationHours(event.target.value)}
              invalid={Boolean(errors.durationHours)}
            />
          </Field>

          <Field
            label="Описание"
            htmlFor="maintenance-type-description"
            className="ref-form__full"
            error={errors.description}
          >
            <Textarea
              id="maintenance-type-description"
              rows={4}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Какие работы входят в обслуживание"
              invalid={Boolean(errors.description)}
            />
          </Field>

          <div className="ref-form__full">
            <Checkbox
              checked={requiresStop}
              onChange={setRequiresStop}
              label="Требуется остановка оборудования"
            />
          </div>
        </div>

        {submitError ? (
          <div className="ref-form__error" role="alert">
            {submitError}
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
