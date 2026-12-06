import type { Priority } from '../../types';
import { PRIORITY_LABELS } from '../../types';
import { Badge } from './Badge';
import type { BadgeColor } from './Badge';
import './PriorityBadge.css';

const PRIORITY_COLORS: Record<Priority, BadgeColor> = {
  low: 'green',
  medium: 'amber',
  high: 'orange',
  critical: 'red',
};

export interface PriorityBadgeProps {
  priority: Priority;
  className?: string;
}

export function PriorityBadge({ priority, className }: PriorityBadgeProps) {
  return (
    <Badge
      color={PRIORITY_COLORS[priority]}
      className={['ui-priority-badge', 'ui-priority-badge--' + priority, className ?? '']
        .filter(Boolean)
        .join(' ')}
    >
      {PRIORITY_LABELS[priority]}
    </Badge>
  );
}
