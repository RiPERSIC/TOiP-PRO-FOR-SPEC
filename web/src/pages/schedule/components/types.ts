import type { Brigade, MaintenanceScheduleEntry, ScheduleStatus, User } from '../../../types';
import { SCHEDULE_STATUS_LABELS } from '../../../types';

/** Запись графика с обогащёнными полями mock-API. */
export interface ScheduleRow extends MaintenanceScheduleEntry {
  equipmentName: string;
  equipmentModel: string;
  equipmentInventoryNumber: string;
  workshopId: string;
  maintenanceTypeName: string;
  brigadeCode?: string;
}

/** Бригада с загруженностью из GET /brigades. */
export interface BrigadeRow extends Brigade {
  workshopName: string;
  activeOrders: number;
  loadPct: number;
  members: User[];
}

export interface WorkshopOption {
  id: string;
  label: string;
}

export const WORKSHOPS: WorkshopOption[] = [
  { id: 'WS-1', label: 'Цех №1 · Механосборочный' },
  { id: 'WS-2', label: 'Цех №2 · Сварочно-термический' },
  { id: 'WS-3', label: 'Цех №3 · Электротехнический' },
];

/** Цвета маркеров календаря — только токены дизайн-системы. */
export const CALENDAR_COLORS: Record<ScheduleStatus, string> = {
  planned: 'var(--text-faint)',
  assigned: 'var(--warning)',
  in_progress: 'var(--primary)',
  done: 'var(--success)',
  overdue: 'var(--danger)',
  canceled: 'var(--wo-canceled)',
};

export const CALENDAR_LEGEND: Array<{ status: ScheduleStatus; label: string }> = [
  { status: 'planned', label: SCHEDULE_STATUS_LABELS.planned },
  { status: 'assigned', label: SCHEDULE_STATUS_LABELS.assigned },
  { status: 'in_progress', label: SCHEDULE_STATUS_LABELS.in_progress },
  { status: 'done', label: SCHEDULE_STATUS_LABELS.done },
  { status: 'overdue', label: SCHEDULE_STATUS_LABELS.overdue },
  { status: 'canceled', label: SCHEDULE_STATUS_LABELS.canceled },
];

/** Приоритет маркеров, когда записей в дне больше трёх. */
export const MARKER_PRIORITY: Record<ScheduleStatus, number> = {
  overdue: 0,
  in_progress: 1,
  assigned: 2,
  done: 3,
  planned: 4,
  canceled: 5,
};
