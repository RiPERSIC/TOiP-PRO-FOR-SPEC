import { describe, expect, it } from 'vitest';
import {
  EQUIPMENT_STATUS_LABELS,
  PRIORITY_LABELS,
  SCHEDULE_STATUS_LABELS,
  WORK_ORDER_STATUS_LABELS,
} from '../types';
import type { EquipmentStatus, Priority, ScheduleStatus, WorkOrderStatus } from '../types';
import {
  equipmentStatusColor,
  priorityColor,
  scheduleStatusColor,
  workOrderStatusColor,
} from './status';

const EQUIPMENT_STATUSES: EquipmentStatus[] = ['active', 'repair', 'idle', 'decommissioned'];
const WORK_ORDER_STATUSES: WorkOrderStatus[] = [
  'created',
  'assigned',
  'in_progress',
  'awaiting_parts',
  'completed',
  'closed',
  'canceled',
];
const SCHEDULE_STATUSES: ScheduleStatus[] = [
  'planned',
  'assigned',
  'in_progress',
  'done',
  'overdue',
  'canceled',
];
const PRIORITIES: Priority[] = ['low', 'medium', 'high', 'critical'];

function expectLabelAndColor(label: unknown, color: unknown) {
  expect(typeof label).toBe('string');
  expect(String(label).length).toBeGreaterThan(0);
  expect(String(label)).not.toContain('undefined');
  expect(typeof color).toBe('string');
  expect(String(color)).toMatch(/^var\(--[\w-]+\)$/);
}

describe('status maps', () => {
  it('статусы оборудования: метка и CSS-переменная', () => {
    for (const status of EQUIPMENT_STATUSES) {
      expectLabelAndColor(EQUIPMENT_STATUS_LABELS[status], equipmentStatusColor(status));
    }
  });

  it('статусы заявок: метка и CSS-переменная', () => {
    for (const status of WORK_ORDER_STATUSES) {
      expectLabelAndColor(WORK_ORDER_STATUS_LABELS[status], workOrderStatusColor(status));
    }
  });

  it('статусы графика ТО: метка и CSS-переменная', () => {
    for (const status of SCHEDULE_STATUSES) {
      expectLabelAndColor(SCHEDULE_STATUS_LABELS[status], scheduleStatusColor(status));
    }
  });

  it('приоритеты: метка и CSS-переменная', () => {
    for (const priority of PRIORITIES) {
      expectLabelAndColor(PRIORITY_LABELS[priority], priorityColor(priority));
    }
  });

  it('неизвестный статус даёт нейтральный цвет', () => {
    expect(equipmentStatusColor('unknown' as EquipmentStatus)).toBe('var(--text-muted)');
    expect(workOrderStatusColor('unknown' as WorkOrderStatus)).toBe('var(--text-muted)');
    expect(scheduleStatusColor('unknown' as ScheduleStatus)).toBe('var(--text-muted)');
    expect(priorityColor('unknown' as Priority)).toBe('var(--text-muted)');
  });

  it('в маппингах нет undefined и пустых меток', () => {
    for (const map of [EQUIPMENT_STATUS_LABELS, WORK_ORDER_STATUS_LABELS, SCHEDULE_STATUS_LABELS, PRIORITY_LABELS]) {
      for (const value of Object.values(map)) {
        expect(typeof value).toBe('string');
        expect(value.trim().length).toBeGreaterThan(0);
        expect(value).not.toBe('undefined');
      }
    }
  });
});
