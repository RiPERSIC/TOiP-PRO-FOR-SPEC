import { Card, EmptyState } from '../../../components/ui';
import type { DowntimeTopItem } from '../../../types';
import { formatNumber } from '../../../utils/format';

export interface DowntimeTopCardProps {
  items: DowntimeTopItem[];
  onEquipmentClick: (equipmentId: string) => void;
}

/** Топ оборудования по простоям — ведомость с относительной шкалой. */
export function DowntimeTopCard({ items, onEquipmentClick }: DowntimeTopCardProps) {
  const maxHours = items.reduce((max, item) => Math.max(max, item.hours), 0);
  const totalHours = items.reduce((sum, item) => sum + item.hours, 0);

  return (
    <Card
      className="dash-downtime-card"
      title="Топ-5 оборудования по простоям"
      subtitle="Часы простоя за месяц · клик по строке — карточка оборудования"
    >
      {items.length === 0 ? (
        <EmptyState title="Простоев нет" description="За текущий месяц простои не зафиксированы." />
      ) : (
        <div className="dash-downtime">
          <div className="dash-downtime__list">
            {items.map((item, index) => {
              const share = maxHours > 0 ? Math.max(6, (item.hours / maxHours) * 100) : 0;
              return (
                <button
                  key={item.equipmentId}
                  type="button"
                  className="dash-downtime__row"
                  onClick={() => onEquipmentClick(item.equipmentId)}
                  title={'Открыть карточку ' + item.label}
                >
                  <span className="dash-downtime__rank">{String(index + 1).padStart(2, '0')}</span>
                  <span className="dash-downtime__body">
                    <span className="dash-downtime__label">{item.label}</span>
                    <span className="dash-downtime__track" aria-hidden="true">
                      <span className="dash-downtime__fill" style={{ width: share + '%' }} />
                    </span>
                  </span>
                  <span className="dash-downtime__hours">{formatNumber(item.hours, 1)} ч</span>
                </button>
              );
            })}
          </div>
          <div className="dash-downtime__total">
            <span className="dash-downtime__total-label">
              Итого по выборке · {formatNumber(items.length)} ед.
            </span>
            <span className="dash-downtime__total-value">{formatNumber(totalHours, 1)} ч</span>
          </div>
        </div>
      )}
    </Card>
  );
}
