import { useEffect, useMemo, useState } from 'react';
import { ApiError, http } from '../../../api/client';
import {
  describeApiError,
  extractFieldErrors,
  pickFieldError,
} from '../../../api/errors';
import {
  Button,
  ErrorState,
  Field,
  Modal,
  Select,
  Skeleton,
  useToast,
} from '../../../components/ui';
import { IconCheck } from '../../../components/ui';
import type { WorkOrder } from '../../../types';
import type { BrigadeWithLoad } from './types';
import '../workorders.css';

export interface AssignBrigadeModalProps {
  open: boolean;
  onClose: () => void;
  workOrderId: string;
  workOrderNumber: string;
  currentBrigadeId?: string;
  brigades: BrigadeWithLoad[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onAssigned: () => void;
}

function brigadeLoad(brigade: BrigadeWithLoad): number {
  return brigade.loadPct ?? Math.min(100, Math.round((brigade.activeOrders / 5) * 100));
}

/** Назначение бригады с показом текущей загруженности. */
export function AssignBrigadeModal({
  open,
  onClose,
  workOrderId,
  workOrderNumber,
  currentBrigadeId,
  brigades,
  loading = false,
  error,
  onRetry,
  onAssigned,
}: AssignBrigadeModalProps) {
  const toast = useToast();
  const [brigadeId, setBrigadeId] = useState(currentBrigadeId ?? '');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBrigadeId(currentBrigadeId ?? '');
    setFieldError(null);
    setSaving(false);
  }, [open, currentBrigadeId]);

  const activeBrigades = useMemo(
    () => brigades.filter((brigade) => brigade.isActive),
    [brigades],
  );

  const selected = activeBrigades.find((brigade) => brigade.id === brigadeId);
  const selectedLoad = selected ? brigadeLoad(selected) : 0;

  const handleAssign = async () => {
    if (!brigadeId) {
      setFieldError('Выберите бригаду.');
      return;
    }
    setSaving(true);
    try {
      await http.post<WorkOrder>('/work-orders/' + encodeURIComponent(workOrderId) + '/assign', {
        brigadeId,
      });
      toast.success('Бригада назначена');
      onAssigned();
      onClose();
    } catch (error) {
      const message = describeApiError(error, 'Не удалось назначить бригаду.');
      const details = extractFieldErrors(error instanceof ApiError ? error.details : undefined);
      setFieldError(pickFieldError(details, 'brigadeId', 'brigade_id', 'brigade') ?? null);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Назначить бригаду"
      size="md"
      onClose={saving ? () => undefined : onClose}
      closeOnBackdrop={!saving}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button
            icon={<IconCheck size={16} />}
            onClick={handleAssign}
            loading={saving}
            disabled={loading || Boolean(error)}
          >
            Назначить
          </Button>
        </>
      }
    >
      <div className="wo-assign">
        <p className="wo-assign__lead">
          Заявка <span className="mono">{workOrderNumber}</span>. Выберите бригаду с учётом
          текущей загрузки.
        </p>

        {error ? (
          <ErrorState message={error} onRetry={onRetry} />
        ) : loading ? (
          <div className="stack">
            <Skeleton h={38} radius="var(--radius-sm)" />
            <Skeleton h={72} radius="var(--radius-md)" />
          </div>
        ) : (
          <>
            <Field label="Бригада" required htmlFor="wo-assign-brigade" error={fieldError}>
              <Select
                id="wo-assign-brigade"
                value={brigadeId}
                onChange={(value) => {
                  setBrigadeId(value);
                  setFieldError(null);
                }}
                options={activeBrigades.map((brigade) => ({
                  value: brigade.id,
                  label:
                    brigade.code +
                    ' · ' +
                    brigade.specialization +
                    ' · загрузка ' +
                    brigadeLoad(brigade) +
                    '%',
                }))}
                placeholder="Выберите бригаду"
                invalid={Boolean(fieldError)}
              />
            </Field>

            {selected ? (
              <div className="wo-brigade-summary">
                <div className="wo-brigade-summary__row">
                  <span>{selected.workshopName || 'Цех не указан'}</span>
                  <span>
                    Активных заявок: <strong>{selected.activeOrders}</strong>
                  </span>
                </div>
                <div
                  className="wo-load-bar"
                  role="img"
                  aria-label={'Загрузка бригады ' + selectedLoad + '%'}
                >
                  <span
                    className={
                      'wo-load-bar__fill' + (selectedLoad >= 80 ? ' is-high' : '')
                    }
                    style={{ width: selectedLoad + '%' }}
                  />
                </div>
                <div className="wo-brigade-summary__hint">
                  Загрузка бригады: {selectedLoad}%
                  {selected.members && selected.members.length > 0
                    ? ' · Состав: ' + selected.members.length + ' чел.'
                    : ''}
                </div>
              </div>
            ) : (
              <p className="wo-assign__hint">
                Загруженность рассчитана по активным заявкам бригады.
              </p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
