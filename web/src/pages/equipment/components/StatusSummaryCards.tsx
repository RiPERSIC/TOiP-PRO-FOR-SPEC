import { Button, Skeleton } from '../../../components/ui';
import { IconRefresh } from '../../../components/ui/icons';
import { EQUIPMENT_STATUS_LABELS } from '../../../types';
import type { EquipmentStatus, EquipmentStatusSlice } from '../../../types';
import { formatNumber } from '../../../utils/format';
import '../equipment.css';

const STATUS_ORDER: EquipmentStatus[] = ['active', 'repair', 'idle', 'decommissioned'];

export interface StatusSummaryCardsProps {
  summary?: EquipmentStatusSlice[];
  loading?: boolean;
  error?: string | null;
  activeStatus: EquipmentStatus | '';
  onSelect: (status: EquipmentStatus) => void;
  onRetry?: () => void;
}

/** Четыре кликабельные карточки статусов оборудования. */
export function StatusSummaryCards({
  summary,
  loading = false,
  error,
  activeStatus,
  onSelect,
  onRetry,
}: StatusSummaryCardsProps) {
  const counts = new Map<EquipmentStatus, number>();
  for (const slice of summary ?? []) counts.set(slice.status, slice.count);

  return (
    <div className="eq-summary-wrap">
      {error ? (
        <div className="eq-summary__error" role="alert">
          <span>Не удалось загрузить сводку по статусам: {error}</span>
          {onRetry ? (
            <Button variant="ghost" size="sm" icon={<IconRefresh size={14} />} onClick={onRetry}>
              Повторить
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="eq-summary" role="group" aria-label="Фильтр оборудования по статусу">
        {STATUS_ORDER.map((status) => {
          const selected = activeStatus === status;
          const count = counts.get(status) ?? 0;
          return (
            <button
              key={status}
              type="button"
              className={['eq-summary__card', selected ? 'is-active' : '']
                .filter(Boolean)
                .join(' ')}
              aria-pressed={selected}
              title={selected ? 'Повторное нажатие сбрасывает фильтр' : undefined}
              onClick={() => onSelect(status)}
            >
              <span className="eq-summary__label">{EQUIPMENT_STATUS_LABELS[status]}</span>
              <span className="eq-summary__value">
                {loading && !summary ? (
                  <Skeleton w={32} h={24} />
                ) : error ? (
                  '—'
                ) : (
                  formatNumber(count)
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
