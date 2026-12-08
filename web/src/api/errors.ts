import { ApiError } from './client';

/**
 * Единый маппинг ошибок REST API для web-клиента.
 *
 * Сервер возвращает { success, data, message, error_code, details }. Для 400
 * details содержит ошибки полей, для импорта — построчные ошибки. UI не должен
 * показывать сырые технические тексты, поэтому сообщения нормализуются здесь.
 */

type FieldErrors = Record<string, string>;

/** Приводит имя поля из details (email, planned_end, PlannedEnd) к общему виду. */
export function normalizeFieldName(field: string): string {
  return field
    .replace(/^\$\./, '')
    .replace(/\[[^\]]*\]/g, '')
    .toLowerCase()
    .replace(/[^a-zа-я0-9]/gi, '');
}

function messageFrom(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || null;
  }
  if (Array.isArray(value)) {
    const parts = value.map(messageFrom).filter((part): part is string => Boolean(part));
    return parts.length ? parts.join(' ') : null;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of ['message', 'error', 'description', 'reason', 'errors']) {
      const message = messageFrom(record[key]);
      if (message) return message;
    }
  }
  return null;
}

function addFieldError(target: FieldErrors, field: string, message: string): void {
  const key = normalizeFieldName(field);
  if (!key || target[key]) return;
  target[key] = message;
}

/**
 * Извлекает ошибки полей из details произвольной формы:
 * [{field, message}], { email: '…' }, { errors: { planned_end: ['…'] } }.
 * Построчные ошибки импорта ({ row, message }) сюда не попадают.
 */
export function extractFieldErrors(details: unknown): FieldErrors {
  const result: FieldErrors = {};

  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (!value || typeof value !== 'object') return;

    const record = value as Record<string, unknown>;
    // Строка импорта: { row: 2, message: '…' } — это не ошибка поля формы.
    if (typeof record.row === 'number' || typeof record.line === 'number') return;

    const field = record.field ?? record.property ?? record.propertyName ?? record.name ?? record.key;
    if (typeof field === 'string') {
      const message = messageFrom(record);
      if (message) addFieldError(result, field, message);
      return;
    }

    for (const [key, entry] of Object.entries(record)) {
      if (key === 'row' || key === 'line') continue;
      if (key === 'errors' || key === 'details') {
        walk(entry);
        continue;
      }
      const message = messageFrom(entry);
      if (message) addFieldError(result, key, message);
      else if (entry && typeof entry === 'object') walk(entry);
    }
  };

  walk(details);
  return result;
}

/** Ищет ошибку поля по любому из вариантов имени. */
export function pickFieldError(errors: FieldErrors, ...fields: string[]): string | undefined {
  for (const field of fields) {
    const message = errors[normalizeFieldName(field)];
    if (message) return message;
  }
  return undefined;
}

/**
 * Человекочитаемое сообщение по HTTP-статусу.
 * 401 намеренно оставляет серверный текст: форма входа подменяет его сама.
 */
export function describeApiError(error: unknown, fallback = 'Не удалось выполнить запрос.'): string {
  if (!(error instanceof ApiError)) {
    if (error instanceof Error && error.message.trim()) return error.message;
    return fallback;
  }

  switch (error.status) {
    case 0:
      return 'Ошибка соединения с сервером. Проверьте доступность сети.';
    case 400:
      return error.message.trim() || 'Проверьте заполнение полей формы.';
    case 401:
      return error.message.trim() || 'Требуется авторизация. Войдите в систему.';
    case 403:
      return 'Недостаточно прав.';
    case 404:
      return 'Не найдено.';
    case 409:
      return (
        error.message.trim() ||
        'Конфликт данных. Обновите страницу и попробуйте ещё раз.'
      );
    case 429: {
      const message = error.message.trim() || 'Слишком много запросов. Попробуйте позже.';
      if (
        typeof error.retryAfter === 'number' &&
        error.retryAfter >= 0 &&
        !/повторите через/i.test(message)
      ) {
        return message.replace(/[.\s]+$/, '') + '. Повторите через ' + error.retryAfter + ' с.';
      }
      return message;
    }
    default:
      if (error.status >= 500) {
        return 'Сервер временно недоступен. Попробуйте позже.';
      }
      return error.message.trim() || fallback;
  }
}

export interface ImportRowError {
  row: number | null;
  message: string;
}

/** Разбирает details импорта: [{ row, message }] или вложенный errors. */
export function extractImportErrors(details: unknown): ImportRowError[] {
  const rows: ImportRowError[] = [];
  const seen = new Set<string>();

  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;

    if (record.errors) walk(record.errors);

    const rawRow = record.row ?? record.line;
    const row =
      typeof rawRow === 'number'
        ? rawRow
        : typeof rawRow === 'string' && rawRow.trim() !== '' && Number.isFinite(Number(rawRow))
          ? Number(rawRow)
          : null;
    const message = messageFrom(record.message ?? record.error ?? record.description ?? record.reason);
    if (message) {
      const key = String(row) + '\u0000' + message;
      if (!seen.has(key)) {
        seen.add(key);
        rows.push({ row, message });
      }
      return;
    }

    for (const entry of Object.values(record)) {
      if (entry && typeof entry === 'object') walk(entry);
    }
  };

  walk(details);
  return rows;
}

/** Извлекает массив ошибок из 400-ответа импорта. */
export function importErrorsFromError(error: unknown): ImportRowError[] {
  if (!(error instanceof ApiError)) return [];
  return extractImportErrors(error.details);
}
