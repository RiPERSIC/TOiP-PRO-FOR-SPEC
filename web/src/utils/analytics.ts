import type { SliceItem } from '../types';
import { PRIORITY_LABELS, WORK_ORDER_TYPE_LABELS } from '../types';

/**
 * Реальный backend может отдавать в `label` сырые ключи (planned/low/...),
 * mock — уже русские подписи. Приводим оба варианта к подписям интерфейса,
 * чтобы легенды и цвета срезов совпадали.
 */
const SLICE_LABELS: Record<string, string> = {
  ...WORK_ORDER_TYPE_LABELS,
  ...PRIORITY_LABELS,
};

export function normalizeSliceLabel(label: string): string {
  return SLICE_LABELS[label] ?? label;
}

export function normalizeSlices(slices: SliceItem[]): SliceItem[] {
  return slices.map((slice) => ({ ...slice, label: normalizeSliceLabel(slice.label) }));
}

/** Верхняя граница точек динамики простоев в контракте UI. */
export const MAX_DOWNTIME_DYNAMICS_POINTS = 120;

/** Защита от слишком длинного ряда: backend уже ограничивает 120 точками. */
export function capDowntimeDynamics<T>(points: T[]): T[] {
  return points.length > MAX_DOWNTIME_DYNAMICS_POINTS
    ? points.slice(0, MAX_DOWNTIME_DYNAMICS_POINTS)
    : points;
}
