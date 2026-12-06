import type { Brigade } from '../../../types';

/** Справочник цехов (совпадает с seed mock-бэкенда). */
export interface WorkshopInfo {
  id: string;
  shortName: string;
  name: string;
}

export const WORKSHOPS: WorkshopInfo[] = [
  { id: 'WS-1', shortName: 'Цех №1', name: 'Цех №1 · Механосборочный цех' },
  { id: 'WS-2', shortName: 'Цех №2', name: 'Цех №2 · Сварочно-термический цех' },
  { id: 'WS-3', shortName: 'Цех №3', name: 'Цех №3 · Электротехнический цех' },
];

export function workshopShortName(workshopId: string | undefined): string {
  if (!workshopId) return '—';
  return WORKSHOPS.find((workshop) => workshop.id === workshopId)?.shortName ?? workshopId;
}

/** Ответ GET /brigades в объёме, нужном дашборду. */
export interface BrigadeListItem extends Brigade {
  workshopName?: string;
  activeOrders?: number;
}
