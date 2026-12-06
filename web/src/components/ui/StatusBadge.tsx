import type { EquipmentStatus, ScheduleStatus, WorkOrderStatus } from '../../types';
import {
  EQUIPMENT_STATUS_LABELS,
  SCHEDULE_STATUS_LABELS,
  WORK_ORDER_STATUS_LABELS,
} from '../../types';
import { Badge } from './Badge';
import type { BadgeColor } from './Badge';
import './StatusBadge.css';

export type AnyStatus = EquipmentStatus | WorkOrderStatus | ScheduleStatus;
export type StatusKind = 'equipment' | 'work_order' | 'schedule';

interface StatusMeta {
  color: BadgeColor;
  label: string;
}

const STATUS_META: Record<AnyStatus, StatusMeta> = {
  active: { color: 'green', label: EQUIPMENT_STATUS_LABELS.active },
  repair: { color: 'amber', label: EQUIPMENT_STATUS_LABELS.repair },
  idle: { color: 'orange', label: EQUIPMENT_STATUS_LABELS.idle },
  decommissioned: { color: 'gray', label: EQUIPMENT_STATUS_LABELS.decommissioned },
  created: { color: 'blue', label: WORK_ORDER_STATUS_LABELS.created },
  assigned: { color: 'violet', label: WORK_ORDER_STATUS_LABELS.assigned },
  in_progress: { color: 'blue', label: WORK_ORDER_STATUS_LABELS.in_progress },
  awaiting_parts: { color: 'amber', label: WORK_ORDER_STATUS_LABELS.awaiting_parts },
  completed: { color: 'green', label: WORK_ORDER_STATUS_LABELS.completed },
  closed: { color: 'gray', label: WORK_ORDER_STATUS_LABELS.closed },
  canceled: { color: 'gray', label: WORK_ORDER_STATUS_LABELS.canceled },
  planned: { color: 'info', label: SCHEDULE_STATUS_LABELS.planned },
  done: { color: 'green', label: SCHEDULE_STATUS_LABELS.done },
  overdue: { color: 'red', label: SCHEDULE_STATUS_LABELS.overdue },
};

const EQUIPMENT_STATUSES: EquipmentStatus[] = ['active', 'repair', 'idle', 'decommissioned'];
const SCHEDULE_STATUSES: ScheduleStatus[] = ['planned', 'assigned', 'in_progress', 'done', 'overdue', 'canceled'];

function isEquipmentStatus(status: AnyStatus): status is EquipmentStatus {
  return (EQUIPMENT_STATUSES as string[]).includes(status);
}

function isScheduleStatus(status: AnyStatus): status is ScheduleStatus {
  return (SCHEDULE_STATUSES as string[]).includes(status);
}

function resolveLabel(status: AnyStatus, kind?: StatusKind): string {
  if (kind === 'equipment' && isEquipmentStatus(status)) return EQUIPMENT_STATUS_LABELS[status];
  if (kind === 'schedule' && isScheduleStatus(status)) return SCHEDULE_STATUS_LABELS[status];
  if (kind === 'work_order' && !isEquipmentStatus(status) && !isScheduleStatus(status)) {
    return WORK_ORDER_STATUS_LABELS[status];
  }
  return STATUS_META[status].label;
}

export interface StatusBadgeProps {
  status: AnyStatus;
  kind?: StatusKind;
  className?: string;
}

export function StatusBadge({ status, kind, className }: StatusBadgeProps) {
  const meta = STATUS_META[status];
  return (
    <Badge color={meta.color} className={['ui-status-badge', className ?? ''].filter(Boolean).join(' ')}>
      <span className="ui-status-badge__dot" aria-hidden="true" />
      {resolveLabel(status, kind)}
    </Badge>
  );
}
