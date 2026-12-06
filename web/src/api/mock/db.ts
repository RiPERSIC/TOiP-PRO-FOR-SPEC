import type { AuditLogEntry, Paginated } from '../../types';
import { MOCK_NOW, SEED } from './seed';

/** Структура изменяемой «базы» mock-бэкенда */
export type Db = typeof SEED;

/** Глубокий клон сид-данных */
export function createDb(): Db {
  return JSON.parse(JSON.stringify(SEED)) as Db;
}

/** Единственный экземпляр базы на время жизни вкладки */
export const db: Db = createDb();

/** Текущий момент mock-мира в ISO */
export function nowIso(): string {
  return new Date(MOCK_NOW.getTime()).toISOString();
}

function numericSuffix(id: string): number {
  const match = id.match(/(\d+)$/);
  return match ? Number(match[1]) : 0;
}

/** Следующий id вида PREFIX-N */
export function nextId(prefix: string, items: Array<{ id: string }>): string {
  let max = 0;
  for (const item of items) max = Math.max(max, numericSuffix(item.id));
  return prefix + (max + 1);
}

/** Следующий id вида PREFIX-001 */
export function nextPaddedId(prefix: string, width: number, items: Array<{ id: string }>): string {
  let max = 0;
  for (const item of items) max = Math.max(max, numericSuffix(item.id));
  return prefix + String(max + 1).padStart(width, '0');
}

/** Номер новой заявки: Z-ГГГГ-NNNN */
export function nextWorkOrderNumber(): string {
  const year = MOCK_NOW.getFullYear();
  const prefix = 'Z-' + year + '-';
  let max = 0;
  for (const wo of db.workOrders) {
    if (!wo.number.startsWith(prefix)) continue;
    max = Math.max(max, numericSuffix(wo.number));
  }
  return prefix + String(max + 1).padStart(4, '0');
}

/** Запись в журнал аудита */
export function writeAudit(
  userId: string,
  entityType: string,
  entityId: string,
  action: AuditLogEntry['action'],
  oldValue?: string,
  newValue?: string,
): void {
  db.audit.push({
    id: nextId('AU-', db.audit),
    userId,
    entityType,
    entityId,
    action,
    oldValue,
    newValue,
    timestamp: nowIso(),
  });
}

/** Постраничная выдача с нормализацией параметров */
export function paginate<T>(items: T[], page: number, pageSize: number): Paginated<T> {
  const safePage = Number.isFinite(page) && page > 0 ? Math.max(1, Math.floor(page)) : 1;
  const safeSize = Number.isFinite(pageSize) && pageSize > 0 ? Math.max(1, Math.min(200, Math.floor(pageSize))) : 25;
  const start = (safePage - 1) * safeSize;
  return {
    items: items.slice(start, start + safeSize),
    total: items.length,
    page: safePage,
    pageSize: safeSize,
  };
}
