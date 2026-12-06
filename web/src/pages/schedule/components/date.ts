// Дата-хелперы для календаря графика ТО.

export { MOCK_TODAY, TODAY_DAY } from '../../../utils/demoClock';

export const MONTH_NAMES = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** Date → «YYYY-MM-DD» в локальной зоне. */
export function toDayString(date: Date): string {
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
}


export function parseDay(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, (month || 1) - 1, date || 1, 12, 0, 0);
}

export function formatMonth(month: Date): string {
  return MONTH_NAMES[month.getMonth()] + ' ' + month.getFullYear();
}

export function daysInMonth(month: Date): number {
  return new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
}

/** Границы месяца в формате YYYY-MM-DD. */
export function monthRange(month: Date): { from: string; to: string } {
  const year = month.getFullYear();
  const monthIndex = month.getMonth() + 1;
  return {
    from: year + '-' + pad2(monthIndex) + '-01',
    to: year + '-' + pad2(monthIndex) + '-' + pad2(daysInMonth(month)),
  };
}

/** Разница в днях: to − from. */
export function dayDiff(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / 86400000);
}

export function formatDayLong(day: string): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parseDay(day));
}

export function isWeekend(date: Date): boolean {
  const weekday = date.getDay();
  return weekday === 0 || weekday === 6;
}
