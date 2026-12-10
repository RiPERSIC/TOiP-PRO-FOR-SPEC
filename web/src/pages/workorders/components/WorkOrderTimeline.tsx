import { StatusBadge } from '../../../components/ui';
import type { WorkOrderStatusEvent } from '../../../types';
import { formatDateTime } from '../../../utils/format';
import { workOrderStatusColor } from '../../../utils/status';

export interface WorkOrderTimelineProps {
  events: WorkOrderStatusEvent[];
  /** Человекочитаемое имя автора события. */
  authorName: (userId: string) => string;
}

/** Вертикальный таймлайн смены статусов заявки. */
export function WorkOrderTimeline({ events, authorName }: WorkOrderTimelineProps) {
  if (events.length === 0) {
    return <p className="muted small">Событий пока нет.</p>;
  }

  return (
    <ol className="wo-timeline">
      {events.map((event) => (
        <li className="wo-timeline__item" key={event.id}>
          <span
            className="wo-timeline__dot"
            style={{ background: workOrderStatusColor(event.status) }}
            aria-hidden="true"
          />
          <div className="wo-timeline__body">
            <div className="wo-timeline__head">
              <StatusBadge status={event.status} kind="work_order" />
              <span className="wo-timeline__time">{formatDateTime(event.changedAt)}</span>
            </div>
            <div className="wo-timeline__author">{event.changedByName || authorName(event.changedById)}</div>
            {event.comment ? <div className="wo-timeline__comment">{event.comment}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
