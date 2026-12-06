import type { Workshop } from '../../../types';

/**
 * Справочник цехов предприятия. Отдельного эндпоинта /workshops в API нет,
 * поэтому используется локальный справочник с идентификаторами из доменной модели.
 */
export const WORKSHOPS: Workshop[] = [
  { id: 'WS-1', shortName: 'Цех №1', name: 'Цех №1 · Механосборочный цех' },
  { id: 'WS-2', shortName: 'Цех №2', name: 'Цех №2 · Сварочно-термический цех' },
  { id: 'WS-3', shortName: 'Цех №3', name: 'Цех №3 · Электротехнический цех' },
];

/** Короткое название цеха («Цех №1»). */
export function workshopShortName(workshopId?: string | null): string {
  if (!workshopId) return '—';
  return WORKSHOPS.find((item) => item.id === workshopId)?.shortName ?? workshopId;
}

/** Полное название цеха («Цех №1 · Механосборочный цех»). */
export function workshopFullName(workshopId?: string | null): string {
  if (!workshopId) return '—';
  return WORKSHOPS.find((item) => item.id === workshopId)?.name ?? workshopId;
}
