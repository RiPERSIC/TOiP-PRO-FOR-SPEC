// Форматирование дат, чисел и длительностей (ru-RU).

const dateFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const timeFormatter = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
});
const numberFormatters = new Map<number, Intl.NumberFormat>();

function getNumberFormatter(digits: number): Intl.NumberFormat {
  let formatter = numberFormatters.get(digits);
  if (!formatter) {
    formatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: digits });
    numberFormatters.set(digits, formatter);
  }
  return formatter;
}

type DateInput = string | number | Date | null | undefined;

function normalizeSpaces(value: string): string {
  return value.replace(/\u00A0/g, ' ');
}

function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parts = value.split('-').map(Number);
    const local = new Date(parts[0], parts[1] - 1, parts[2]);
    return Number.isNaN(local.getTime()) ? null : local;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** «09.03.2026» */
export function formatDate(iso: DateInput): string {
  const date = toDate(iso);
  return date ? normalizeSpaces(dateFormatter.format(date)) : '—';
}

/** «09.03.2026 14:30» */
export function formatDateTime(iso: DateInput): string {
  const date = toDate(iso);
  if (!date) return '—';
  return normalizeSpaces(dateFormatter.format(date) + ' ' + timeFormatter.format(date));
}

/** «1 234,5» */
export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const safeDigits = Math.max(0, Math.min(6, Math.trunc(digits)));
  const formatted = getNumberFormatter(safeDigits).format(value);
  return normalizeSpaces(formatted);
}

/** «18 000 ₽» */
export function formatMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return formatNumber(value, 0) + ' ₽';
}

/** Русская форма множественного числа: pluralRu(21, 'заявка', 'заявки', 'заявок') → 'заявка'. */
export function pluralRu(count: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(count));
  const tail100 = abs % 100;
  const tail10 = abs % 10;
  if (tail100 > 10 && tail100 < 20) return many;
  if (tail10 === 1) return one;
  if (tail10 >= 2 && tail10 <= 4) return few;
  return many;
}

/** «142 ч» */
export function formatHours(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return formatNumber(value, Number.isInteger(value) ? 0 : 1) + ' ч';
}

/** «3,4 дн.» */
export function formatDuration(days: number | null | undefined): string {
  if (days === null || days === undefined || Number.isNaN(days)) return '—';
  return formatNumber(days, 1) + ' дн.';
}

/** «2 ч назад», «через 3 дн.» */
export function formatRelative(iso: DateInput): string {
  const date = toDate(iso);
  if (!date) return '—';

  const diffMs = Date.now() - date.getTime();
  const future = diffMs < 0;
  const absMs = Math.abs(diffMs);
  const minutes = Math.floor(absMs / 60_000);
  const hours = Math.floor(absMs / 3_600_000);
  const days = Math.floor(absMs / 86_400_000);

  if (minutes < 1) return 'только что';
  if (minutes >= 60 * 24 * 7) return formatDate(iso);

  const value = minutes < 60 ? minutes + ' мин' : hours < 24 ? hours + ' ч' : days + ' дн.';
  return future ? 'через ' + value : value + ' назад';
}
