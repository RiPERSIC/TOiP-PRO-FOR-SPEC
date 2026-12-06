import { Badge } from '../../../components/ui';
import type { BadgeColor } from '../../../components/ui';
import { WORK_ORDER_TYPE_LABELS } from '../../../types';
import type { WorkOrderType } from '../../../types';
import './WorkOrderTypeBadge.css';

const TYPE_COLORS: Record<WorkOrderType, BadgeColor> = {
  planned: 'blue',
  emergency: 'red',
  current: 'gray',
};

export interface WorkOrderTypeBadgeProps {
  type: WorkOrderType;
  className?: string;
}

/** Бейдж типа заявки: плановая / аварийная / текущая. */
export function WorkOrderTypeBadge({ type, className }: WorkOrderTypeBadgeProps) {
  return (
    <Badge
      color={TYPE_COLORS[type]}
      className={['wo-type-badge', className ?? ''].filter(Boolean).join(' ')}
    >
      {WORK_ORDER_TYPE_LABELS[type]}
    </Badge>
  );
}
