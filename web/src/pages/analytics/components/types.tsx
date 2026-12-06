// Фильтры, даты и справочники экрана «Аналитика».

import type { QueryParams } from '../../../api/client';
import type { WorkOrderType } from '../../../types';
import { TODAY_DAY } from '../../../utils/demoClock';

export type AnalyticsPeriod = 'day' | 'week' | 'month' | 'quarter' | 'year';

export interface AnalyticsFilterValues {
  period: AnalyticsPeriod;
  from: string;
  to: string;
  workshopIds: string[];
  workOrderType: WorkOrderType | 'all';
  equipmentId: string;
  equipmentLabel: string;
}

export interface SavedAnalyticsFilter {
  id: string;
  name: string;
  filters: AnalyticsFilterValues;
  createdAt: string;
}

export const SAVED_FILTERS_KEY = 'toir.savedFilters';

export { MOCK_TODAY, TODAY_DAY } from '../../../utils/demoClock';

export const WORKSHOPS = [
  { id: 'WS-1', shortName: 'Цех №1', name: 'Цех №1 · Механосборочный цех' },
  { id: 'WS-2', shortName: 'Цех №2', name: 'Цех №2 · Сварочно-термический цех' },
  { id: 'WS-3', shortName: 'Цех №3', name: 'Цех №3 · Электротехнический цех' },
] as const;

export const PERIOD_OPTIONS: { value: AnalyticsPeriod; label: string }[] = [
  { value: 'day', label: 'День' },
  { value: 'week', label: 'Неделя' },
  { value: 'month', label: 'Месяц' },
  { value: 'quarter', label: 'Квартал' },
  { value: 'year', label: 'Год' },
];

export const WORK_ORDER_TYPE_OPTIONS: { value: WorkOrderType | 'all'; label: string }[] = [
  { value: 'all', label: 'Все заявки' },
  { value: 'planned', label: 'Плановые' },
  { value: 'emergency', label: 'Аварийные' },
  { value: 'current', label: 'Текущие' },
];

/** Цвета срезов по типам заявок (метки приходят с бэкенда). */
export const TYPE_SLICE_COLORS: Record<string, string> = {
  Плановая: 'var(--primary)',
  Текущая: 'var(--info)',
  Аварийная: 'var(--danger)',
};

/** Цвета срезов по приоритетам (метки приходят с бэкенда). */
export const PRIORITY_SLICE_COLORS: Record<string, string> = {
  Низкий: 'var(--pr-low)',
  Средний: 'var(--pr-medium)',
  Высокий: 'var(--pr-high)',
  Критический: 'var(--pr-critical)',
};

export const MONTH_NAMES = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** Date → «YYYY-MM-DD» в локальной зоне. */
export function toDayString(date: Date): string {
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}

export function parseDay(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  const fallbackYear = Number(TODAY_DAY.slice(0, 4));
  return new Date(year || fallbackYear, (month || 1) - 1, date || 1, 12, 0, 0);
}

export function isDayString(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseDay(value).getTime());
}

export function addDays(day: string, days: number): string {
  const date = parseDay(day);
  date.setDate(date.getDate() + days);
  return toDayString(date);
}

export function addMonths(day: string, months: number): string {
  const date = parseDay(day);
  const targetDay = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(targetDay, lastDay));
  return toDayString(date);
}

export function monthStart(day: string): string {
  return day.slice(0, 8) + '01';
}

export function monthRange(day: string): { from: string; to: string } {
  const start = monthStart(day);
  const date = parseDay(start);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  return { from: start, to: toDayString(end) };
}

export function shiftMonth(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1, 12, 0, 0);
}

export function formatMonthTitle(date: Date): string {
  return MONTH_NAMES[date.getMonth()] + ' ' + date.getFullYear();
}

const dayLongFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const dayLongLabels = new Map<string, string>();

export function formatDayLong(day: string): string {
  const cached = dayLongLabels.get(day);
  if (cached !== undefined) return cached;
  const label = dayLongFormatter.format(parseDay(day));
  if (dayLongLabels.size >= 512) dayLongLabels.clear();
  dayLongLabels.set(day, label);
  return label;
}

export function isWeekend(date: Date): boolean {
  const weekday = date.getDay();
  return weekday === 0 || weekday === 6;
}

function quarterStart(day: string): string {
  const date = parseDay(day);
  const month = Math.floor(date.getMonth() / 3) * 3;
  return toDayString(new Date(date.getFullYear(), month, 1, 12, 0, 0));
}

/** Границы периода относительно mock-«сегодня». */
export function periodRange(period: AnalyticsPeriod): { from: string; to: string } {
  switch (period) {
    case 'day':
      return { from: TODAY_DAY, to: TODAY_DAY };
    case 'week':
      return { from: addDays(TODAY_DAY, -6), to: TODAY_DAY };
    case 'quarter':
      return { from: quarterStart(TODAY_DAY), to: TODAY_DAY };
    case 'year':
      return { from: TODAY_DAY.slice(0, 4) + '-01-01', to: TODAY_DAY };
    case 'month':
    default:
      return { from: addMonths(TODAY_DAY, -1), to: TODAY_DAY };
  }
}

export function defaultFilters(): AnalyticsFilterValues {
  const range = periodRange('month');
  return {
    period: 'month',
    from: range.from,
    to: range.to,
    workshopIds: [],
    workOrderType: 'all',
    equipmentId: '',
    equipmentLabel: '',
  };
}

export function cloneFilters(filters: AnalyticsFilterValues): AnalyticsFilterValues {
  return { ...filters, workshopIds: [...filters.workshopIds] };
}

/** Убирает из фильтров «висящие» значения (метка без выбранного оборудования). */
export function normalizeFilters(filters: AnalyticsFilterValues): AnalyticsFilterValues {
  return {
    ...filters,
    workshopIds: Array.from(new Set(filters.workshopIds)),
    equipmentLabel: filters.equipmentId ? filters.equipmentLabel : '',
  };
}

export function filtersEqual(left: AnalyticsFilterValues, right: AnalyticsFilterValues): boolean {
  return (
    left.period === right.period &&
    left.from === right.from &&
    left.to === right.to &&
    left.workOrderType === right.workOrderType &&
    left.equipmentId === right.equipmentId &&
    left.equipmentLabel === right.equipmentLabel &&
    left.workshopIds.slice().sort().join(',') === right.workshopIds.slice().sort().join(',')
  );
}

export function filtersToQuery(filters: AnalyticsFilterValues): QueryParams {
  return {
    period: filters.period,
    from: filters.from || undefined,
    to: filters.to || undefined,
    workshopIds: filters.workshopIds.length > 0 ? filters.workshopIds.join(',') : undefined,
    workOrderType: filters.workOrderType !== 'all' ? filters.workOrderType : undefined,
    equipmentId: filters.equipmentId || undefined,
  };
}

export function formatPeriodLabel(from: string, to: string): string {
  const format = (day: string): string => {
    if (!isDayString(day)) return '—';
    return day.slice(8, 10) + '.' + day.slice(5, 7) + '.' + day.slice(0, 4);
  };
  return format(from) + ' — ' + format(to);
}

export function workshopShortName(workshopId: string | undefined): string {
  if (!workshopId) return '—';
  return WORKSHOPS.find((workshop) => workshop.id === workshopId)?.shortName ?? workshopId;
}

export function workshopName(workshopId: string | undefined): string {
  if (!workshopId) return '—';
  return WORKSHOPS.find((workshop) => workshop.id === workshopId)?.name ?? workshopId;
}

export function workshopScopeLabel(workshopIds: string[]): string {
  if (workshopIds.length === 0) return 'все цеха';
  return workshopIds.map((id) => workshopShortName(id)).join(', ');
}

export function exportSuffix(query: QueryParams): string {
  const from = typeof query.from === 'string' ? query.from : '';
  const to = typeof query.to === 'string' ? query.to : '';
  if (!from && !to) return 'period';
  return [from, to].filter(Boolean).join('_');
}

function normalizeFilterValues(value: unknown): AnalyticsFilterValues | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const period = record.period;
  if (period !== 'day' && period !== 'week' && period !== 'month' && period !== 'quarter' && period !== 'year') {
    return null;
  }
  const range = periodRange(period);
  const from = isDayString(record.from) ? record.from : range.from;
  const to = isDayString(record.to) ? record.to : range.to;
  const workshopIds = Array.isArray(record.workshopIds)
    ? record.workshopIds.filter(
        (id): id is string => typeof id === 'string' && WORKSHOPS.some((workshop) => workshop.id === id),
      )
    : [];
  const type = record.workOrderType;
  const workOrderType: WorkOrderType | 'all' =
    type === 'planned' || type === 'emergency' || type === 'current' ? type : 'all';
  const equipmentId = typeof record.equipmentId === 'string' ? record.equipmentId : '';
  const equipmentLabel = typeof record.equipmentLabel === 'string' ? record.equipmentLabel : '';
  return {
    period,
    from,
    to,
    workshopIds,
    workOrderType,
    equipmentId,
    equipmentLabel: equipmentId ? equipmentLabel : '',
  };
}

export function loadSavedFilters(): SavedAnalyticsFilter[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SAVED_FILTERS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: SavedAnalyticsFilter[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;
      if (typeof record.id !== 'string' || typeof record.name !== 'string') continue;
      const filters = normalizeFilterValues(record.filters);
      if (!filters) continue;
      result.push({
        id: record.id,
        name: record.name,
        filters,
        createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
      });
    }
    return result;
  } catch {
    return [];
  }
}

export function persistSavedFilters(filters: SavedAnalyticsFilter[]): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(SAVED_FILTERS_KEY, JSON.stringify(filters));
    return true;
  } catch {
    return false;
  }
}

/** Начальные фильтры с учётом ?workshopId= из URL (поддерживает повтор и «WS-1,WS-2»). */
export function initialFilters(workshopIds: string[]): AnalyticsFilterValues {
  const filters = defaultFilters();
  const valid = workshopIds
    .flatMap((value) => value.split(','))
    .map((value) => value.trim())
    .filter((id) => WORKSHOPS.some((workshop) => workshop.id === id));
  if (valid.length > 0) filters.workshopIds = Array.from(new Set(valid));
  return filters;
}
