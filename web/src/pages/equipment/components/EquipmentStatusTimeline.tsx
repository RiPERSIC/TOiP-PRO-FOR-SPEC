import { StatusBadge } from '../../../components/ui';
import type { EquipmentStatusEvent } from '../../../types';
import { formatDateTime } from '../../../utils/format';
import { equipmentStatusColor } from '../../../utils/status';
import '../equipment.css';

export interface EquipmentStatusTimelineProps {
  events: EquipmentStatusEvent[];
}

/** Компактный таймлайн истории статусов оборудования. */
export function EquipmentStatusTimeline({ events }: EquipmentStatusTimelineProps) {
  const ordered = events
    .slice()
    .sort((left, right) => left.changedAt.localeCompare(right.changedAt));

  return (
    <ol className="eq-timeline">
      {ordered.map((event) => (
        <li className="eq-timeline__item" key={event.id}>
          <span
            className="eq-timeline__dot"
            style={{ background: equipmentStatusColor(event.status) }}
            aria-hidden="true"
          />
          <div className="eq-timeline__head">
            <StatusBadge status={event.status} kind="equipment" />
            <span className="eq-timeline__time">{formatDateTime(event.changedAt)}</span>
          </div>
          {event.comment ? <div className="eq-timeline__comment">{event.comment}</div> : null}
        </li>
      ))}
    </ol>
  );
}
