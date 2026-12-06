import type { EquipmentStatus, Priority, ScheduleStatus, WorkOrderStatus } from '../types';

/** CSS-переменная цвета статуса оборудования */
export function equipmentStatusColor(status: EquipmentStatus): string {
  switch (status) {
    case 'active':
      return 'var(--st-active)';
    case 'repair':
      return 'var(--st-repair)';
    case 'idle':
      return 'var(--st-idle)';
    case 'decommissioned':
      return 'var(--st-decommissioned)';
    default:
      return 'var(--text-muted)';
  }
}

/** CSS-переменная цвета статуса заявки */
export function workOrderStatusColor(status: WorkOrderStatus): string {
  switch (status) {
    case 'created':
      return 'var(--wo-created)';
    case 'assigned':
      return 'var(--wo-assigned)';
    case 'in_progress':
      return 'var(--wo-in_progress)';
    case 'awaiting_parts':
      return 'var(--wo-awaiting)';
    case 'completed':
      return 'var(--wo-completed)';
    case 'closed':
      return 'var(--wo-closed)';
    case 'canceled':
      return 'var(--wo-canceled)';
    default:
      return 'var(--text-muted)';
  }
}

/** CSS-переменная цвета статуса записи графика ТО */
export function scheduleStatusColor(status: ScheduleStatus): string {
  switch (status) {
    case 'planned':
      return 'var(--info)';
    case 'assigned':
      return 'var(--wo-assigned)';
    case 'in_progress':
      return 'var(--wo-in_progress)';
    case 'done':
      return 'var(--success)';
    case 'overdue':
      return 'var(--danger)';
    case 'canceled':
      return 'var(--wo-canceled)';
    default:
      return 'var(--text-muted)';
  }
}

/** CSS-переменная цвета приоритета заявки */
export function priorityColor(priority: Priority): string {
  switch (priority) {
    case 'low':
      return 'var(--pr-low)';
    case 'medium':
      return 'var(--pr-medium)';
    case 'high':
      return 'var(--pr-high)';
    case 'critical':
      return 'var(--pr-critical)';
    default:
      return 'var(--text-muted)';
  }
}
