import { describe, expect, it } from 'vitest';
import { capDowntimeDynamics, MAX_DOWNTIME_DYNAMICS_POINTS, normalizeSlices } from './analytics';

describe('analytics utils', () => {
  it('переводит сырые ключи срезов в русские подписи', () => {
    expect(
      normalizeSlices([
        { label: 'planned', value: 3 },
        { label: 'emergency', value: 1 },
        { label: 'low', value: 2 },
        { label: 'critical', value: 1 },
      ]),
    ).toEqual([
      { label: 'Плановая', value: 3 },
      { label: 'Аварийная', value: 1 },
      { label: 'Низкий', value: 2 },
      { label: 'Критический', value: 1 },
    ]);
  });

  it('не меняет уже русские и неизвестные подписи', () => {
    expect(normalizeSlices([{ label: 'Текущая', value: 4 }, { label: 'Другое', value: 1 }])).toEqual([
      { label: 'Текущая', value: 4 },
      { label: 'Другое', value: 1 },
    ]);
  });

  it('ограничивает динамику простоев 120 точками', () => {
    const points = Array.from({ length: 150 }, (_, index) => index);
    expect(capDowntimeDynamics(points)).toHaveLength(MAX_DOWNTIME_DYNAMICS_POINTS);
    expect(capDowntimeDynamics(points)[0]).toBe(0);
    expect(capDowntimeDynamics(points.slice(0, 30))).toHaveLength(30);
  });
});
