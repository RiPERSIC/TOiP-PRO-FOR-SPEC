import type {
  ApiResponse, AppNotification, BrigadeEfficiencyRow, DashboardPayload, DowntimeDetailRow,
  DowntimeDynamicsPoint, DowntimeRow, Equipment, EquipmentStatus, EquipmentStatusSlice, ExportLink,
  GlobalSearchResults, MaintenanceScheduleEntry, MaintenanceType, Material, MaterialUsageRow,
  NotificationSeverity, Priority, RequestsByStatusRow, ScheduleCompletionRow, ScheduleStatus,
  SliceItem, User, UserRole, Violation, WorkOrder, WorkOrderStatus, WorkOrderType,
  WorkshopScheduleCompletion,
} from '../../types';
import {
  PRIORITY_LABELS, SCHEDULE_STATUS_LABELS, WORK_ORDER_STATUS_LABELS,
  WORK_ORDER_TRANSITIONS, WORK_ORDER_TYPE_LABELS,
} from '../../types';
import { MOCK_NOW } from './seed';
import { db, nextId, nextPaddedId, nextWorkOrderNumber, nowIso, paginate, writeAudit } from './db';
import { signToken, verifyToken } from './jwt';

// ============================================================
// Контекст запроса
// ============================================================

export interface RequestCtx {
  method: string;
  path: string;
  query: Record<string, string>;
  body: Record<string, unknown>;
  user: User | null;
  rawToken?: string;
}

interface AuthedCtx extends RequestCtx {
  user: User;
}

// ============================================================
// Базовые ответы и утилиты
// ============================================================

function ok<T>(data: T, message = 'OK'): ApiResponse<T> {
  return { success: true, data, message };
}

function fail(code: string, message: string): ApiResponse<null> {
  return { success: false, data: null, message, error_code: code };
}

function validationError(fields: string[]): ApiResponse<null> {
  const unique = Array.from(new Set(fields));
  return fail('VALIDATION_ERROR', 'Некорректно заполнены поля: ' + unique.join(', ') + '.');
}

function notFound(what = 'Запись'): ApiResponse<null> {
  return fail('NOT_FOUND', what + ' не найдена.');
}

function conflict(message: string): ApiResponse<null> {
  return fail('CONFLICT', message);
}

function forbidden(): ApiResponse<null> {
  return fail('FORBIDDEN', 'Недостаточно прав для выполнения операции.');
}

function deny(ctx: AuthedCtx, roles: UserRole[]): ApiResponse<null> | null {
  return roles.includes(ctx.user.role) ? null : forbidden();
}

/** Мастер работает только с заявками своего цеха; admin/engineer — без ограничений */
function masterWorkshopError(user: User, workshopId: string): ApiResponse<null> | null {
  if (user.role !== 'master') return null;
  if (!user.workshopId || user.workshopId !== workshopId) {
    return fail('FORBIDDEN', 'Мастер может работать только с заявками оборудования своего цеха.');
  }
  return null;
}

/** Член бригады выполняет только заявки своей бригады */
function brigadeScopeError(user: User, wo: WorkOrder): ApiResponse<null> | null {
  if (user.role !== 'brigade_member') return null;
  if (!user.brigadeId || wo.brigadeId !== user.brigadeId) {
    return fail('FORBIDDEN', 'Член бригады может выполнять только заявки своей бригады.');
  }
  return null;
}

function str(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  return typeof value === 'string' ? value.trim() : '';
}

function num(body: Record<string, unknown>, key: string): number | null {
  const value = body[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function bool(body: Record<string, unknown>, key: string): boolean | null {
  const value = body[key];
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return null;
}

function requiredFields(body: Record<string, unknown>, fields: string[]): string[] {
  return fields.filter((field) => {
    const value = body[field];
    if (value === undefined || value === null) return true;
    return typeof value === 'string' && value.trim() === '';
  });
}

function isIso(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '' && !Number.isNaN(new Date(value).getTime());
}

function isDay(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day, 12, 0, 0);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function splitList(value?: string): string[] {
  return value ? value.split(',').map((v) => v.trim()).filter(Boolean) : [];
}

function intParam(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function round(value: number, digits = 1): number {
  const factor = Math.pow(10, digits);
  return Math.round(value * factor) / factor;
}

function average(values: number[]): number {
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;
}

function timeOf(value?: string): number {
  return value ? new Date(value).getTime() : 0;
}

function localDay(value: string | Date): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  const pad = (n: number): string => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function shiftDate(base: Date, days: number): Date {
  const d = new Date(base.getTime());
  d.setDate(d.getDate() + days);
  return d;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

function parseDateInput(value: string): Date | null {
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dateOnly) {
    const day = dateOnly[1] + '-' + dateOnly[2] + '-' + dateOnly[3];
    if (!isDay(day)) return null;
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

interface DateRange {
  from: Date;
  to: Date;
}

function periodRange(query: Record<string, string>, defaultPeriod = 'month'): DateRange {
  const period = query.period || defaultPeriod;
  const now = MOCK_NOW;
  let from: Date;
  let to: Date;
  switch (period) {
    case 'day':
      from = startOfDay(now);
      to = endOfDay(now);
      break;
    case 'week':
      from = startOfDay(shiftDate(now, -6));
      to = endOfDay(now);
      break;
    case 'quarter': {
      const quarterStart = Math.floor(now.getMonth() / 3) * 3;
      from = new Date(now.getFullYear(), quarterStart, 1);
      to = new Date(now.getFullYear(), quarterStart + 3, 0, 23, 59, 59, 999);
      break;
    }
    case 'year':
      from = new Date(now.getFullYear(), 0, 1);
      to = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
      break;
    case 'month':
    default:
      from = new Date(now.getFullYear(), now.getMonth(), 1);
      to = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
      break;
  }
  if (query.from) {
    const parsed = parseDateInput(query.from);
    if (parsed) from = startOfDay(parsed);
  }
  if (query.to) {
    const parsed = parseDateInput(query.to);
    if (parsed) to = endOfDay(parsed);
  }
  return { from, to };
}

function inRange(value: string | undefined, range: DateRange): boolean {
  if (!value) return false;
  const time = new Date(value).getTime();
  return time >= range.from.getTime() && time <= range.to.getTime();
}

function dayInRange(day: string, range: DateRange): boolean {
  const time = new Date(day + 'T12:00:00').getTime();
  return time >= range.from.getTime() && time <= range.to.getTime();
}

const ACTIVE_STATUSES: WorkOrderStatus[] = ['created', 'assigned', 'in_progress', 'awaiting_parts'];
const STATUS_ORDER: WorkOrderStatus[] = ['created', 'assigned', 'in_progress', 'awaiting_parts', 'completed', 'closed', 'canceled'];

function isOverdue(wo: WorkOrder): boolean {
  return ACTIVE_STATUSES.includes(wo.status) && !!wo.plannedEnd && new Date(wo.plannedEnd).getTime() < MOCK_NOW.getTime();
}

function isScheduleOverdue(entry: MaintenanceScheduleEntry): boolean {
  return entry.status === 'overdue' || (entry.plannedDate < localDay(MOCK_NOW) && entry.status !== 'done' && entry.status !== 'canceled');
}

function priorityRank(priority: Priority): number {
  return { low: 1, medium: 2, high: 3, critical: 4 }[priority];
}

function matchesWorkshop(workshopId: string, query: Record<string, string>): boolean {
  const ids = splitList(query.workshopIds).concat(splitList(query.workshopId));
  return ids.length === 0 || ids.includes(workshopId);
}

function orderMatchesFilters(wo: WorkOrder, query: Record<string, string>): boolean {
  if (!matchesWorkshop(wo.workshopId, query)) return false;
  const type = query.workOrderType || query.type;
  if (type && type !== 'all' && wo.type !== type) return false;
  if (query.equipmentId && wo.equipmentId !== query.equipmentId) return false;
  return true;
}

function filteredOrders(query: Record<string, string>, dateField: 'createdAt' | 'actualEnd' = 'createdAt'): WorkOrder[] {
  const range = periodRange(query);
  return db.workOrders.filter((wo) => orderMatchesFilters(wo, query) && inRange(wo[dateField], range));
}

function completionDays(wo: WorkOrder): number {
  const end = wo.actualEnd ? new Date(wo.actualEnd).getTime() : MOCK_NOW.getTime();
  const start = wo.actualStart ? new Date(wo.actualStart).getTime() : new Date(wo.createdAt).getTime();
  return Math.max(0, (end - start) / 86400000);
}

function transitionError(from: WorkOrderStatus, to: WorkOrderStatus): string | null {
  if (WORK_ORDER_TRANSITIONS[from].includes(to)) return null;
  return 'Недопустимый переход статуса: ' + WORK_ORDER_STATUS_LABELS[from] + ' → ' + WORK_ORDER_STATUS_LABELS[to] + '.';
}

function addNotification(
  type: AppNotification['type'],
  title: string,
  body: string,
  link: string,
  severity: NotificationSeverity,
): void {
  db.notifications.unshift({
    id: nextId('NF-', db.notifications),
    type,
    title,
    body,
    link,
    isRead: false,
    createdAt: nowIso(),
    severity,
  });
}

// ============================================================
// Auth
// ============================================================

const LOGIN_WINDOW_MS = 60_000;
const LOGIN_BLOCK_MS = 60_000;
const LOGIN_MAX_ATTEMPTS = 5;
const loginAttempts = new Map<
  string,
  { count: number; firstAt: number; blockedUntil: number }
>();

function authLogin(ctx: RequestCtx): ApiResponse<unknown> {
  const invalid = requiredFields(ctx.body, ['email', 'password']);
  if (invalid.length) return validationError(invalid);
  const email = str(ctx.body, 'email').toLowerCase();
  const password = str(ctx.body, 'password');
  const now = Date.now();
  const attempt = loginAttempts.get(email);

  if (attempt && attempt.blockedUntil > now) {
    const seconds = Math.max(1, Math.ceil((attempt.blockedUntil - now) / 1000));
    return fail(
      'TOO_MANY_REQUESTS',
      'Слишком много попыток входа. Повторите через ' + seconds + ' с.',
    );
  }

  const user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user || password !== 'toir2027') {
    const next =
      !attempt || now - attempt.firstAt > LOGIN_WINDOW_MS
        ? { count: 1, firstAt: now, blockedUntil: 0 }
        : { ...attempt, count: attempt.count + 1, blockedUntil: 0 };
    if (next.count >= LOGIN_MAX_ATTEMPTS) {
      next.blockedUntil = now + LOGIN_BLOCK_MS;
      loginAttempts.set(email, next);
      return fail(
        'TOO_MANY_REQUESTS',
        'Слишком много попыток входа. Повторите через 60 с.',
      );
    }
    loginAttempts.set(email, next);
    return fail('UNAUTHORIZED', 'Неверный email или пароль.');
  }
  loginAttempts.delete(email);
  if (!user.isActive) return fail('FORBIDDEN', 'Учётная запись деактивирована.');
  writeAudit(user.id, 'user', user.id, 'update', undefined, 'login');
  return ok(
    { accessToken: signToken(user, 3600, 'access'), refreshToken: signToken(user, 7 * 86400, 'refresh'), user },
    'Вход выполнен.',
  );
}

function authRefresh(ctx: RequestCtx): ApiResponse<unknown> {
  const token = str(ctx.body, 'refreshToken');
  const payload = token ? verifyToken(token) : null;
  if (!payload || payload.typ !== 'refresh') {
    return fail('UNAUTHORIZED', 'Сессия недействительна. Войдите в систему заново.');
  }
  const user = db.users.find((u) => u.id === payload.sub);
  if (!user || !user.isActive) return fail('UNAUTHORIZED', 'Сессия недействительна. Войдите в систему заново.');
  return ok(
    { accessToken: signToken(user, 3600, 'access'), refreshToken: signToken(user, 7 * 86400, 'refresh'), user },
    'Токен обновлён.',
  );
}

// ============================================================
// Оборудование
// ============================================================

function equipmentList(ctx: AuthedCtx): ApiResponse<unknown> {
  const search = (ctx.query.search ?? '').toLowerCase().trim();
  const statuses = splitList(ctx.query.status);
  let items = db.equipment.filter((e) => {
    if (!matchesWorkshop(e.workshopId, ctx.query)) return false;
    if (statuses.length && !statuses.includes(e.status)) return false;
    if (!search) return true;
    return (e.name + ' ' + e.model + ' ' + e.inventoryNumber).toLowerCase().includes(search);
  });
  items = items.slice().sort((a, b) => a.id.localeCompare(b.id));
  return ok(paginate(items, intParam(ctx.query.page, 1), intParam(ctx.query.pageSize, 25)));
}

function equipmentSummary(): ApiResponse<unknown> {
  const statuses: EquipmentStatus[] = ['active', 'repair', 'idle', 'decommissioned'];
  const slices: EquipmentStatusSlice[] = statuses.map((status) => ({
    status,
    count: db.equipment.filter((e) => e.status === status).length,
  }));
  return ok(slices);
}

function equipmentDetail(id: string): ApiResponse<unknown> {
  const equipment = db.equipment.find((e) => e.id === id);
  if (!equipment) return notFound('Оборудование');
  const history = db.equipmentStatusEvents
    .filter((e) => e.equipmentId === id)
    .slice()
    .sort((a, b) => a.changedAt.localeCompare(b.changedAt));
  const workOrders = db.workOrders
    .filter((w) => w.equipmentId === id)
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const schedule = db.schedule
    .filter((s) => s.equipmentId === id)
    .slice()
    .sort((a, b) => b.plannedDate.localeCompare(a.plannedDate));
  const workshop = db.workshops.find((w) => w.id === equipment.workshopId) ?? null;
  const totalDowntimeHours = round(workOrders.reduce((sum, order) => sum + (order.downtimeHours ?? 0), 0));
  return ok({ equipment, workshop, history, workOrders, schedule, totalDowntimeHours });
}

function equipmentCreate(ctx: AuthedCtx): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer']);
  if (denied) return denied;
  const invalid = requiredFields(ctx.body, ['name', 'model', 'workshopId', 'commissioningDate']);
  if (invalid.length) return validationError(invalid);
  if (!db.workshops.some((w) => w.id === str(ctx.body, 'workshopId'))) return validationError(['workshopId']);
  if (!isDay(str(ctx.body, 'commissioningDate'))) return validationError(['commissioningDate']);
  for (const field of ['startDate', 'warrantyUntil'] as const) {
    const value = str(ctx.body, field);
    if (value && !isDay(value)) return validationError([field]);
  }
  const status = str(ctx.body, 'status') || 'active';
  if (!['active', 'repair', 'idle', 'decommissioned'].includes(status)) return validationError(['status']);
  const id = nextPaddedId('EQ-', 3, db.equipment);
  const equipment: Equipment = {
    id,
    inventoryNumber: str(ctx.body, 'inventoryNumber') || id,
    name: str(ctx.body, 'name'),
    model: str(ctx.body, 'model'),
    factoryNumber: str(ctx.body, 'factoryNumber') || undefined,
    commissioningDate: str(ctx.body, 'commissioningDate'),
    startDate: str(ctx.body, 'startDate') || undefined,
    workshopId: str(ctx.body, 'workshopId'),
    location: str(ctx.body, 'location') || undefined,
    status: status as EquipmentStatus,
    manufacturer: str(ctx.body, 'manufacturer') || undefined,
    warrantyUntil: str(ctx.body, 'warrantyUntil') || undefined,
    passportUrl: str(ctx.body, 'passportUrl') || undefined,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  db.equipment.push(equipment);
  db.equipmentStatusEvents.push({
    id: nextId('ESE-', db.equipmentStatusEvents),
    equipmentId: id,
    status: equipment.status,
    changedAt: nowIso(),
    comment: 'Оборудование добавлено в систему',
  });
  writeAudit(ctx.user.id, 'equipment', id, 'create', undefined, 'status=' + equipment.status);
  return ok(equipment, 'Оборудование добавлено.');
}

function equipmentUpdate(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer']);
  if (denied) return denied;
  const equipment = db.equipment.find((e) => e.id === id);
  if (!equipment) return notFound('Оборудование');
  const invalid: string[] = [];
  for (const field of ['name', 'model'] as const) {
    if (field in ctx.body && !str(ctx.body, field)) invalid.push(field);
  }
  for (const field of ['commissioningDate', 'startDate', 'warrantyUntil'] as const) {
    if (!(field in ctx.body)) continue;
    const value = str(ctx.body, field);
    if (!value) {
      if (field === 'commissioningDate') invalid.push(field);
    } else if (!isDay(value)) {
      invalid.push(field);
    }
  }
  const workshopId = 'workshopId' in ctx.body ? str(ctx.body, 'workshopId') : equipment.workshopId;
  if (!db.workshops.some((w) => w.id === workshopId)) invalid.push('workshopId');
  const status = 'status' in ctx.body ? str(ctx.body, 'status') : equipment.status;
  if (!['active', 'repair', 'idle', 'decommissioned'].includes(status)) invalid.push('status');
  if (invalid.length) return validationError(invalid);

  const oldValue = JSON.stringify(equipment);
  if ('name' in ctx.body) equipment.name = str(ctx.body, 'name');
  if ('model' in ctx.body) equipment.model = str(ctx.body, 'model');
  if ('inventoryNumber' in ctx.body) equipment.inventoryNumber = str(ctx.body, 'inventoryNumber');
  for (const field of ['factoryNumber', 'startDate', 'location', 'manufacturer', 'warrantyUntil', 'passportUrl'] as const) {
    if (field in ctx.body) equipment[field] = str(ctx.body, field) || undefined;
  }
  if ('commissioningDate' in ctx.body) equipment.commissioningDate = str(ctx.body, 'commissioningDate');
  equipment.workshopId = workshopId;
  if (status !== equipment.status) {
    equipment.status = status as EquipmentStatus;
    db.equipmentStatusEvents.push({
      id: nextId('ESE-', db.equipmentStatusEvents),
      equipmentId: id,
      status: equipment.status,
      changedAt: nowIso(),
      comment: str(ctx.body, 'comment') || 'Изменение статуса',
    });
  }
  equipment.updatedAt = nowIso();
  writeAudit(ctx.user.id, 'equipment', id, 'update', oldValue, JSON.stringify(equipment));
  return ok(equipment, 'Оборудование обновлено.');
}

function equipmentDelete(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer']);
  if (denied) return denied;
  const equipment = db.equipment.find((e) => e.id === id);
  if (!equipment) return notFound('Оборудование');
  const hasActiveOrders = db.workOrders.some((w) => w.equipmentId === id && ACTIVE_STATUSES.includes(w.status));
  const hasPlanned = db.schedule.some((s) => s.equipmentId === id && ['planned', 'assigned', 'in_progress', 'overdue'].includes(s.status));
  if (hasActiveOrders || hasPlanned) {
    return conflict('Оборудование используется в активных заявках или графике ТО и не может быть удалено.');
  }
  db.equipment = db.equipment.filter((e) => e.id !== id);
  db.equipmentStatusEvents = db.equipmentStatusEvents.filter((e) => e.equipmentId !== id);
  db.schedule = db.schedule.filter((s) => s.equipmentId !== id);
  writeAudit(ctx.user.id, 'equipment', id, 'delete', JSON.stringify(equipment));
  return ok({ id }, 'Оборудование удалено.');
}

// ============================================================
// Заявки: общий конструктор
// ============================================================

interface NewWorkOrderInput {
  equipmentId: string;
  type: WorkOrderType;
  priority: Priority;
  description: string;
  reason?: string;
  brigadeId?: string;
  plannedStart?: string;
  plannedEnd?: string;
  createdById: string;
  status?: 'created' | 'assigned';
  scheduleEntryId?: string;
}

function addStatusEvent(workOrderId: string, status: WorkOrderStatus, changedById: string, comment: string): void {
  db.workOrderEvents.push({
    id: nextId('WOE-', db.workOrderEvents),
    workOrderId,
    status,
    changedById,
    changedAt: nowIso(),
    comment,
  });
}

function createWorkOrderRecord(input: NewWorkOrderInput): WorkOrder {
  const equipment = db.equipment.find((e) => e.id === input.equipmentId);
  const number = nextWorkOrderNumber();
  const status = input.status ?? 'created';
  const wo: WorkOrder = {
    id: number,
    number,
    equipmentId: input.equipmentId,
    workshopId: equipment?.workshopId ?? 'WS-1',
    type: input.type,
    priority: input.priority,
    status,
    description: input.description,
    reason: input.reason,
    brigadeId: input.brigadeId,
    createdById: input.createdById,
    createdAt: nowIso(),
    plannedStart: input.plannedStart,
    plannedEnd: input.plannedEnd,
    scheduleEntryId: input.scheduleEntryId,
    updatedAt: nowIso(),
  };
  db.workOrders.push(wo);
  addStatusEvent(wo.id, 'created', input.createdById, 'Заявка создана');
  if (status === 'assigned' && input.brigadeId) {
    const brigade = db.brigades.find((b) => b.id === input.brigadeId);
    addStatusEvent(wo.id, 'assigned', input.createdById, 'Назначена ' + (brigade?.code ?? 'бригаде'));
  }
  writeAudit(input.createdById, 'work_order', wo.id, 'create', undefined, 'status=' + status);
  return wo;
}

// ============================================================
// Виды ТО
// ============================================================

function activeScheduleForType(typeId: string): boolean {
  return db.schedule.some(
    (s) => s.maintenanceTypeId === typeId && ['planned', 'assigned', 'in_progress', 'overdue'].includes(s.status),
  );
}

function maintenanceTypesList(ctx: AuthedCtx): ApiResponse<unknown> {
  const isActive = ctx.query.isActive;
  const items = db.maintenanceTypes.filter((t) => {
    if (isActive === '1' || isActive === 'true') return t.isActive;
    if (isActive === '0' || isActive === 'false') return !t.isActive;
    return true;
  });
  return ok(items);
}

function maintenanceTypeCreate(ctx: AuthedCtx): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer']);
  if (denied) return denied;
  const invalid = requiredFields(ctx.body, ['name']);
  if (invalid.length) return validationError(invalid);
  const periodicityDays = num(ctx.body, 'periodicityDays');
  const durationHours = num(ctx.body, 'durationHours');
  if (periodicityDays === null || periodicityDays < 0) return validationError(['periodicityDays']);
  if (durationHours === null || durationHours <= 0) return validationError(['durationHours']);
  const id = nextId('TO-', db.maintenanceTypes.filter((t) => /^TO-\d+$/.test(t.id)));
  const type: MaintenanceType = {
    id,
    name: str(ctx.body, 'name'),
    description: str(ctx.body, 'description'),
    periodicityDays,
    durationHours,
    requiresStop: bool(ctx.body, 'requiresStop') ?? false,
    isActive: bool(ctx.body, 'isActive') ?? true,
  };
  db.maintenanceTypes.push(type);
  writeAudit(ctx.user.id, 'maintenance_type', id, 'create', undefined, JSON.stringify(type));
  return ok(type, 'Вид ТО создан.');
}

function maintenanceTypeUpdate(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer']);
  if (denied) return denied;
  const type = db.maintenanceTypes.find((t) => t.id === id);
  if (!type) return notFound('Вид ТО');
  const oldValue = JSON.stringify(type);
  const next = { ...type };
  if ('name' in ctx.body) {
    const name = str(ctx.body, 'name');
    if (!name) return validationError(['name']);
    next.name = name;
  }
  if ('description' in ctx.body) next.description = str(ctx.body, 'description');
  if ('periodicityDays' in ctx.body) {
    const value = num(ctx.body, 'periodicityDays');
    if (value === null || value < 0) return validationError(['periodicityDays']);
    next.periodicityDays = value;
  }
  if ('durationHours' in ctx.body) {
    const value = num(ctx.body, 'durationHours');
    if (value === null || value <= 0) return validationError(['durationHours']);
    next.durationHours = value;
  }
  if ('requiresStop' in ctx.body) next.requiresStop = bool(ctx.body, 'requiresStop') ?? type.requiresStop;
  if ('isActive' in ctx.body) {
    const nextActive = bool(ctx.body, 'isActive');
    if (nextActive === null) return validationError(['isActive']);
    if (!nextActive && type.isActive && activeScheduleForType(id)) {
      return conflict('Нельзя деактивировать вид ТО: есть активные записи графика.');
    }
    next.isActive = nextActive;
  }
  Object.assign(type, next);
  writeAudit(ctx.user.id, 'maintenance_type', id, 'update', oldValue, JSON.stringify(type));
  return ok(type, 'Вид ТО обновлён.');
}

function maintenanceTypeDelete(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer']);
  if (denied) return denied;
  const type = db.maintenanceTypes.find((t) => t.id === id);
  if (!type) return notFound('Вид ТО');
  if (activeScheduleForType(id)) {
    return conflict('Нельзя деактивировать вид ТО: есть активные записи графика.');
  }
  const oldValue = JSON.stringify(type);
  type.isActive = false;
  writeAudit(ctx.user.id, 'maintenance_type', id, 'update', oldValue, JSON.stringify(type));
  return ok(type, 'Вид ТО деактивирован.');
}

// ============================================================
// График ТО
// ============================================================

function enrichSchedule(entry: MaintenanceScheduleEntry): Record<string, unknown> {
  const equipment = db.equipment.find((e) => e.id === entry.equipmentId);
  const type = db.maintenanceTypes.find((t) => t.id === entry.maintenanceTypeId);
  const brigade = entry.brigadeId ? db.brigades.find((b) => b.id === entry.brigadeId) : undefined;
  return {
    ...entry,
    equipmentName: equipment?.name ?? '',
    equipmentModel: equipment?.model ?? '',
    equipmentInventoryNumber: equipment?.inventoryNumber ?? '',
    workshopId: equipment?.workshopId ?? '',
    maintenanceTypeName: type?.name ?? '',
    brigadeCode: brigade?.code,
  };
}

function scheduleList(ctx: AuthedCtx): ApiResponse<unknown> {
  const equipmentIds = splitList(ctx.query.equipmentId);
  const statuses = splitList(ctx.query.status);
  const typeIds = splitList(ctx.query.maintenanceTypeId);
  const search = (ctx.query.search ?? '').toLowerCase().trim();
  const from = ctx.query.from ? ctx.query.from.slice(0, 10) : '';
  const to = ctx.query.to ? ctx.query.to.slice(0, 10) : '';
  let items = db.schedule.filter((entry) => {
    if (equipmentIds.length && !equipmentIds.includes(entry.equipmentId)) return false;
    if (statuses.length && !statuses.includes(entry.status)) return false;
    if (typeIds.length && !typeIds.includes(entry.maintenanceTypeId)) return false;
    const equipment = db.equipment.find((e) => e.id === entry.equipmentId);
    if (!matchesWorkshop(equipment?.workshopId ?? '', ctx.query)) return false;
    if (from && entry.plannedDate < from) return false;
    if (to && entry.plannedDate > to) return false;
    if (search) {
      const haystack = (equipment?.name ?? '') + ' ' + (equipment?.model ?? '') + ' ' + (equipment?.inventoryNumber ?? '');
      if (!haystack.toLowerCase().includes(search)) return false;
    }
    return true;
  });
  items = items.slice().sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || a.id.localeCompare(b.id, undefined, { numeric: true }));
  const page = paginate(items, intParam(ctx.query.page, 1), intParam(ctx.query.pageSize, 25));
  return ok({ ...page, items: page.items.map(enrichSchedule) });
}

function scheduleUpcoming(ctx: AuthedCtx): ApiResponse<unknown> {
  const days = Math.max(1, intParam(ctx.query.days, 7));
  const today = localDay(MOCK_NOW);
  const last = localDay(shiftDate(MOCK_NOW, days));
  const items = db.schedule
    .filter((entry) => entry.plannedDate >= today && entry.plannedDate <= last && entry.status !== 'done' && entry.status !== 'canceled')
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || a.id.localeCompare(b.id, undefined, { numeric: true }))
    .map(enrichSchedule);
  return ok(items);
}

function scheduleOverdue(): ApiResponse<unknown> {
  const items = db.schedule
    .filter(isScheduleOverdue)
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || a.id.localeCompare(b.id, undefined, { numeric: true }))
    .map((entry) => ({ ...enrichSchedule(entry), status: 'overdue' as ScheduleStatus }));
  return ok(items);
}

function scheduleCreate(ctx: AuthedCtx): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer', 'master']);
  if (denied) return denied;
  const invalid = requiredFields(ctx.body, ['equipmentId', 'maintenanceTypeId', 'plannedDate']);
  if (invalid.length) return validationError(invalid);
  const equipmentId = str(ctx.body, 'equipmentId');
  const maintenanceTypeId = str(ctx.body, 'maintenanceTypeId');
  const plannedDate = str(ctx.body, 'plannedDate');
  if (!db.equipment.some((e) => e.id === equipmentId)) return validationError(['equipmentId']);
  if (!db.maintenanceTypes.some((t) => t.id === maintenanceTypeId)) return validationError(['maintenanceTypeId']);
  if (!isDay(plannedDate)) return validationError(['plannedDate']);
  const brigadeId = str(ctx.body, 'brigadeId') || undefined;
  if (brigadeId && !db.brigades.some((b) => b.id === brigadeId)) return validationError(['brigadeId']);
  const status = (str(ctx.body, 'status') || 'planned') as ScheduleStatus;
  if (!['planned', 'assigned', 'in_progress', 'done', 'overdue', 'canceled'].includes(status)) return validationError(['status']);
  const entry: MaintenanceScheduleEntry = {
    id: nextId('MS-', db.schedule),
    equipmentId,
    maintenanceTypeId,
    plannedDate,
    status,
    brigadeId,
    createdAt: nowIso(),
    note: str(ctx.body, 'note') || undefined,
  };
  db.schedule.push(entry);
  writeAudit(ctx.user.id, 'schedule', entry.id, 'create', undefined, JSON.stringify(entry));
  return ok(entry, 'Запись графика создана.');
}

function scheduleUpdate(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer', 'master']);
  if (denied) return denied;
  const entry = db.schedule.find((s) => s.id === id);
  if (!entry) return notFound('Запись графика');
  const oldValue = JSON.stringify(entry);
  const next = { ...entry };
  if ('equipmentId' in ctx.body) {
    const value = str(ctx.body, 'equipmentId');
    if (!db.equipment.some((e) => e.id === value)) return validationError(['equipmentId']);
    next.equipmentId = value;
  }
  if ('maintenanceTypeId' in ctx.body) {
    const value = str(ctx.body, 'maintenanceTypeId');
    if (!db.maintenanceTypes.some((t) => t.id === value)) return validationError(['maintenanceTypeId']);
    next.maintenanceTypeId = value;
  }
  if ('plannedDate' in ctx.body) {
    const value = str(ctx.body, 'plannedDate');
    if (!isDay(value)) return validationError(['plannedDate']);
    next.plannedDate = value;
  }
  if ('status' in ctx.body) {
    const value = str(ctx.body, 'status');
    if (!['planned', 'assigned', 'in_progress', 'done', 'overdue', 'canceled'].includes(value)) return validationError(['status']);
    next.status = value as ScheduleStatus;
  }
  if ('brigadeId' in ctx.body) {
    const value = str(ctx.body, 'brigadeId');
    if (value && !db.brigades.some((b) => b.id === value)) return validationError(['brigadeId']);
    next.brigadeId = value || undefined;
  }
  if ('note' in ctx.body) next.note = str(ctx.body, 'note') || undefined;
  Object.assign(entry, next);
  writeAudit(ctx.user.id, 'schedule', id, 'update', oldValue, JSON.stringify(entry));
  return ok(entry, 'Запись графика обновлена.');
}

function scheduleDelete(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer', 'master']);
  if (denied) return denied;
  const entry = db.schedule.find((s) => s.id === id);
  if (!entry) return notFound('Запись графика');
  const linked = db.workOrders.some((w) => w.scheduleEntryId === id && ACTIVE_STATUSES.includes(w.status));
  if (linked) return conflict('По записи графика есть активная заявка, удаление невозможно.');
  db.schedule = db.schedule.filter((s) => s.id !== id);
  writeAudit(ctx.user.id, 'schedule', id, 'delete', JSON.stringify(entry));
  return ok({ id }, 'Запись графика удалена.');
}

function scheduleCreateRequest(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'master', 'engineer']);
  if (denied) return denied;
  const entry = db.schedule.find((s) => s.id === id);
  if (!entry) return notFound('Запись графика');
  if (entry.status === 'done' || entry.status === 'canceled') {
    return conflict('Нельзя создать заявку по завершённой или отменённой записи графика.');
  }
  if (db.workOrders.some((w) => w.scheduleEntryId === id && ACTIVE_STATUSES.includes(w.status))) {
    return conflict('По записи графика уже создана активная заявка.');
  }
  const type = db.maintenanceTypes.find((t) => t.id === entry.maintenanceTypeId);
  const equipment = db.equipment.find((e) => e.id === entry.equipmentId);
  if (!type || !equipment) return notFound('Данные графика');
  const scopeError = masterWorkshopError(ctx.user, equipment.workshopId);
  if (scopeError) return scopeError;
  const plannedStart = new Date(entry.plannedDate + 'T09:00:00').toISOString();
  const plannedEnd = new Date(new Date(plannedStart).getTime() + type.durationHours * 3600000).toISOString();
  const wo = createWorkOrderRecord({
    equipmentId: entry.equipmentId,
    type: 'planned',
    priority: isScheduleOverdue(entry) ? 'high' : 'medium',
    description: 'Плановое ТО: ' + type.name + ' — ' + equipment.name + ' ' + equipment.model,
    reason: 'Запись графика ' + entry.id,
    brigadeId: entry.brigadeId,
    plannedStart,
    plannedEnd,
    createdById: ctx.user.id,
    status: entry.brigadeId ? 'assigned' : 'created',
    scheduleEntryId: entry.id,
  });
  writeAudit(ctx.user.id, 'schedule', entry.id, 'update', SCHEDULE_STATUS_LABELS[entry.status], 'work_order=' + wo.number);
  return ok(wo, 'Заявка по графику создана.');
}

// ============================================================
// Заявки
// ============================================================

function workOrderSort(items: WorkOrder[], sort: string, order?: string): WorkOrder[] {
  const parts = sort.split('_');
  const key = parts[0] || 'createdAt';
  const direction = (parts[1] === 'asc' || order === 'asc') ? 1 : -1;
  return items.slice().sort((a, b) => {
    let result = 0;
    switch (key) {
      case 'priority':
        result = (priorityRank(a.priority) - priorityRank(b.priority)) * direction;
        break;
      case 'plannedEnd':
        result = (timeOf(a.plannedEnd) - timeOf(b.plannedEnd)) * direction;
        break;
      case 'number':
        result = a.number.localeCompare(b.number) * direction;
        break;
      case 'updatedAt':
        result = (timeOf(a.updatedAt) - timeOf(b.updatedAt)) * direction;
        break;
      default:
        result = (timeOf(a.createdAt) - timeOf(b.createdAt)) * direction;
    }
    return result !== 0 ? result : a.number.localeCompare(b.number);
  });
}

function workOrdersList(ctx: AuthedCtx): ApiResponse<unknown> {
  const statuses = splitList(ctx.query.status);
  const priorities = splitList(ctx.query.priority);
  const types = splitList(ctx.query.type);
  const equipmentIds = splitList(ctx.query.equipmentId);
  const brigadeIds = splitList(ctx.query.brigadeId);
  const search = (ctx.query.search ?? '').toLowerCase().trim();
  let items = db.workOrders.filter((wo) => {
    if (!matchesWorkshop(wo.workshopId, ctx.query)) return false;
    if (statuses.length && !statuses.includes(wo.status)) return false;
    if (priorities.length && !priorities.includes(wo.priority)) return false;
    if (types.length && !types.includes(wo.type)) return false;
    if (equipmentIds.length && !equipmentIds.includes(wo.equipmentId)) return false;
    if (brigadeIds.length && !brigadeIds.includes(wo.brigadeId ?? '')) return false;
    if (ctx.query.overdue === '1' && !isOverdue(wo)) return false;
    if (!search) return true;
    const equipment = db.equipment.find((e) => e.id === wo.equipmentId);
    return (wo.number + ' ' + wo.description + ' ' + (wo.reason ?? '') + ' ' + (equipment?.name ?? '') + ' ' + (equipment?.model ?? ''))
      .toLowerCase()
      .includes(search);
  });
  items = workOrderSort(items, ctx.query.sort ?? 'createdAt_desc', ctx.query.order);
  const page = paginate(items, intParam(ctx.query.page, 1), intParam(ctx.query.pageSize, 25));
  return ok({
    ...page,
    items: page.items.map((wo) => {
      const equipment = db.equipment.find((e) => e.id === wo.equipmentId);
      const brigade = wo.brigadeId ? db.brigades.find((b) => b.id === wo.brigadeId) : undefined;
      const createdBy = db.users.find((u) => u.id === wo.createdById);
      return {
        ...wo,
        equipmentName: equipment?.name ?? '',
        equipmentModel: equipment?.model ?? '',
        brigadeCode: brigade?.code,
        createdByName: createdBy?.fullName ?? '',
        isOverdue: isOverdue(wo),
      };
    }),
  });
}

function workOrderDetail(id: string): ApiResponse<unknown> {
  const wo = db.workOrders.find((w) => w.id === id);
  if (!wo) return notFound('Заявка');
  const timeline = db.workOrderEvents
    .filter((e) => e.workOrderId === id)
    .slice()
    .sort((a, b) => a.changedAt.localeCompare(b.changedAt));
  const materials = db.writeOffs
    .filter((w) => w.workOrderId === id)
    .map((w) => {
      const material = db.materials.find((m) => m.id === w.materialId);
      return { ...w, materialName: material?.name ?? '', unit: material?.unit ?? '' };
    });
  return ok({
    workOrder: { ...wo, isOverdue: isOverdue(wo) },
    timeline,
    materials,
    equipment: db.equipment.find((e) => e.id === wo.equipmentId) ?? null,
    brigade: wo.brigadeId ? db.brigades.find((b) => b.id === wo.brigadeId) ?? null : null,
    createdBy: db.users.find((u) => u.id === wo.createdById) ?? null,
  });
}

function workOrderCreate(ctx: AuthedCtx): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'master', 'engineer']);
  if (denied) return denied;
  const invalid = requiredFields(ctx.body, ['equipmentId', 'type', 'priority', 'description']);
  if (invalid.length) return validationError(invalid);
  const equipmentId = str(ctx.body, 'equipmentId');
  const type = str(ctx.body, 'type') as WorkOrderType;
  const priority = str(ctx.body, 'priority') as Priority;
  const equipment = db.equipment.find((e) => e.id === equipmentId);
  if (!equipment) return validationError(['equipmentId']);
  const scopeError = masterWorkshopError(ctx.user, equipment.workshopId);
  if (scopeError) return scopeError;
  if (!['planned', 'emergency', 'current'].includes(type)) return validationError(['type']);
  if (!['low', 'medium', 'high', 'critical'].includes(priority)) return validationError(['priority']);
  const brigadeId = str(ctx.body, 'brigadeId') || undefined;
  if (brigadeId && !db.brigades.some((b) => b.id === brigadeId && b.isActive)) return validationError(['brigadeId']);
  const plannedStart = str(ctx.body, 'plannedStart') || undefined;
  const plannedEnd = str(ctx.body, 'plannedEnd') || undefined;
  if (plannedStart && !isIso(plannedStart)) return validationError(['plannedStart']);
  if (plannedEnd && !isIso(plannedEnd)) return validationError(['plannedEnd']);
  const wo = createWorkOrderRecord({
    equipmentId,
    type,
    priority,
    description: str(ctx.body, 'description'),
    reason: str(ctx.body, 'reason') || undefined,
    brigadeId,
    plannedStart,
    plannedEnd,
    createdById: ctx.user.id,
    status: 'created',
  });
  if (priority === 'critical') {
    addNotification('work_order', 'Новая заявка ' + wo.number, 'Создана критическая заявка по оборудованию ' + equipmentId + '.', '/work-orders/' + wo.id, 'critical');
  }
  return ok(wo, 'Заявка создана.');
}

function workOrderUpdate(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer', 'master']);
  if (denied) return denied;
  const wo = db.workOrders.find((w) => w.id === id);
  if (!wo) return notFound('Заявка');
  const scopeError = masterWorkshopError(ctx.user, wo.workshopId);
  if (scopeError) return scopeError;
  if (wo.status === 'completed' || wo.status === 'closed' || wo.status === 'canceled') {
    return conflict('Завершённую или отменённую заявку нельзя редактировать.');
  }
  const oldValue = JSON.stringify(wo);
  const next = { ...wo };
  if ('description' in ctx.body) {
    const value = str(ctx.body, 'description');
    if (!value) return validationError(['description']);
    next.description = value;
  }
  if ('reason' in ctx.body) next.reason = str(ctx.body, 'reason') || undefined;
  if ('type' in ctx.body) {
    const value = str(ctx.body, 'type');
    if (!['planned', 'emergency', 'current'].includes(value)) return validationError(['type']);
    next.type = value as WorkOrderType;
  }
  if ('priority' in ctx.body) {
    const value = str(ctx.body, 'priority');
    if (!['low', 'medium', 'high', 'critical'].includes(value)) return validationError(['priority']);
    next.priority = value as Priority;
  }
  if ('brigadeId' in ctx.body) {
    const value = str(ctx.body, 'brigadeId');
    if (value && !db.brigades.some((b) => b.id === value && b.isActive)) return validationError(['brigadeId']);
    next.brigadeId = value || undefined;
  }
  for (const field of ['plannedStart', 'plannedEnd'] as const) {
    if (!(field in ctx.body)) continue;
    const value = str(ctx.body, field);
    if (value && !isIso(value)) return validationError([field]);
    next[field] = value || undefined;
  }
  Object.assign(wo, next);
  wo.updatedAt = nowIso();
  writeAudit(ctx.user.id, 'work_order', id, 'update', oldValue, JSON.stringify(wo));
  return ok(wo, 'Заявка обновлена.');
}

function workOrderDelete(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer', 'master']);
  if (denied) return denied;
  const wo = db.workOrders.find((w) => w.id === id);
  if (!wo) return notFound('Заявка');
  const scopeError = masterWorkshopError(ctx.user, wo.workshopId);
  if (scopeError) return scopeError;
  if (wo.status !== 'created') return conflict('Удалить можно только заявку в статусе «Создана».');
  db.workOrders = db.workOrders.filter((w) => w.id !== id);
  db.workOrderEvents = db.workOrderEvents.filter((e) => e.workOrderId !== id);
  writeAudit(ctx.user.id, 'work_order', id, 'delete', JSON.stringify(wo));
  return ok({ id }, 'Заявка удалена.');
}

function markEquipmentRepair(equipmentId: string, orderNumber: string, userId: string): void {
  const equipment = db.equipment.find((e) => e.id === equipmentId);
  if (!equipment || equipment.status === 'repair' || equipment.status === 'decommissioned') return;
  const oldStatus = equipment.status;
  equipment.status = 'repair';
  equipment.updatedAt = nowIso();
  db.equipmentStatusEvents.push({
    id: nextId('ESE-', db.equipmentStatusEvents),
    equipmentId,
    status: 'repair',
    changedAt: nowIso(),
    comment: 'Начало ремонта по заявке ' + orderNumber,
  });
  writeAudit(userId, 'equipment', equipmentId, 'status_change', oldStatus, 'repair');
}

function releaseEquipment(equipmentId: string, userId: string): void {
  const hasActive = db.workOrders.some((w) => w.equipmentId === equipmentId && ACTIVE_STATUSES.includes(w.status));
  if (hasActive) return;
  const equipment = db.equipment.find((e) => e.id === equipmentId);
  if (!equipment || equipment.status !== 'repair') return;
  equipment.status = 'active';
  equipment.updatedAt = nowIso();
  db.equipmentStatusEvents.push({
    id: nextId('ESE-', db.equipmentStatusEvents),
    equipmentId,
    status: 'active',
    changedAt: nowIso(),
    comment: 'Ремонт завершён, оборудование введено в работу',
  });
  writeAudit(userId, 'equipment', equipmentId, 'status_change', 'repair', 'active');
}

function workOrderAssign(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer', 'master']);
  if (denied) return denied;
  const wo = db.workOrders.find((w) => w.id === id);
  if (!wo) return notFound('Заявка');
  const scopeError = masterWorkshopError(ctx.user, wo.workshopId);
  if (scopeError) return scopeError;
  const brigadeId = str(ctx.body, 'brigadeId');
  if (!brigadeId) return validationError(['brigadeId']);
  const brigade = db.brigades.find((b) => b.id === brigadeId && b.isActive);
  if (!brigade) return validationError(['brigadeId']);
  const error = transitionError(wo.status, 'assigned');
  if (error) return conflict(error);
  const oldStatus = wo.status;
  wo.status = 'assigned';
  wo.brigadeId = brigadeId;
  wo.updatedAt = nowIso();
  addStatusEvent(wo.id, 'assigned', ctx.user.id, 'Назначена ' + brigade.code);
  writeAudit(ctx.user.id, 'work_order', id, 'status_change', oldStatus, 'assigned');
  return ok(wo, 'Заявка назначена бригаде.');
}

function workOrderStart(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['master', 'admin', 'brigade_member']);
  if (denied) return denied;
  const wo = db.workOrders.find((w) => w.id === id);
  if (!wo) return notFound('Заявка');
  const brigadeError = brigadeScopeError(ctx.user, wo);
  if (brigadeError) return brigadeError;
  const scopeError = masterWorkshopError(ctx.user, wo.workshopId);
  if (scopeError) return scopeError;
  const error = transitionError(wo.status, 'in_progress');
  if (error) return conflict(error);
  const equipment = db.equipment.find((e) => e.id === wo.equipmentId);
  if (equipment?.status === 'decommissioned') return conflict('Оборудование выведено из эксплуатации.');
  const oldStatus = wo.status;
  wo.status = 'in_progress';
  wo.actualStart = nowIso();
  wo.updatedAt = nowIso();
  addStatusEvent(wo.id, 'in_progress', ctx.user.id, 'Начало работ');
  writeAudit(ctx.user.id, 'work_order', id, 'status_change', oldStatus, 'in_progress');
  markEquipmentRepair(wo.equipmentId, wo.number, ctx.user.id);
  return ok(wo, 'Работы по заявке начаты.');
}

function workOrderComplete(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['master', 'admin', 'brigade_member']);
  if (denied) return denied;
  const wo = db.workOrders.find((w) => w.id === id);
  if (!wo) return notFound('Заявка');
  const brigadeError = brigadeScopeError(ctx.user, wo);
  if (brigadeError) return brigadeError;
  const scopeError = masterWorkshopError(ctx.user, wo.workshopId);
  if (scopeError) return scopeError;
  const error = transitionError(wo.status, 'completed');
  if (error) return conflict(error);
  const report = str(ctx.body, 'report');
  if (!report) return validationError(['report']);
  const rawMaterials = Array.isArray(ctx.body.materials) ? ctx.body.materials : [];
  const items: Array<{ materialId: string; quantity: number }> = [];
  const invalid: string[] = [];
  for (const raw of rawMaterials) {
    if (!raw || typeof raw !== 'object') {
      invalid.push('materials');
      continue;
    }
    const record = raw as Record<string, unknown>;
    const materialId = typeof record.materialId === 'string' ? record.materialId : '';
    const quantity = typeof record.quantity === 'number' ? record.quantity : Number(record.quantity);
    if (!materialId || !Number.isFinite(quantity) || quantity <= 0) {
      invalid.push('materials');
      continue;
    }
    items.push({ materialId, quantity });
  }
  if (invalid.length) return validationError(invalid);
  const requestedByMaterial = new Map<string, number>();
  for (const item of items) {
    requestedByMaterial.set(item.materialId, round((requestedByMaterial.get(item.materialId) ?? 0) + item.quantity, 2));
  }
  for (const [materialId, requested] of requestedByMaterial) {
    const material = db.materials.find((m) => m.id === materialId);
    if (!material) {
      invalid.push('materials.materialId');
      continue;
    }
    if (material.quantity < requested) {
      return conflict('Недостаточно материала «' + material.name + '»: остаток ' + material.quantity + ' ' + material.unit + '.');
    }
  }
  if (invalid.length) return validationError(invalid);
  const oldStatus = wo.status;
  for (const item of items) {
    const material = db.materials.find((m) => m.id === item.materialId);
    if (!material) continue;
    material.quantity = round(material.quantity - item.quantity, 2);
    db.writeOffs.push({
      id: nextId('MR-', db.writeOffs),
      workOrderId: wo.id,
      materialId: material.id,
      quantity: item.quantity,
      priceAtWriteOff: material.price,
      createdAt: nowIso(),
      comment: 'Списание по заявке ' + wo.number,
      writtenOffById: ctx.user.id,
    });
  }
  wo.status = 'completed';
  wo.actualEnd = nowIso();
  wo.completionReport = report;
  wo.downtimeHours = wo.actualStart ? round(Math.max(0, (MOCK_NOW.getTime() - new Date(wo.actualStart).getTime()) / 3600000)) : 0;
  wo.updatedAt = nowIso();
  addStatusEvent(wo.id, 'completed', ctx.user.id, 'Завершена: отчёт приложен');
  writeAudit(ctx.user.id, 'work_order', id, 'status_change', oldStatus, 'completed');
  addNotification('work_order', 'Заявка ' + wo.number + ' выполнена, требует закрытия', 'Работы завершены, отчёт приложен.', '/work-orders/' + wo.id, 'info');
  return ok(wo, 'Заявка выполнена.');
}

function workOrderClose(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['master', 'admin']);
  if (denied) return denied;
  const wo = db.workOrders.find((w) => w.id === id);
  if (!wo) return notFound('Заявка');
  const scopeError = masterWorkshopError(ctx.user, wo.workshopId);
  if (scopeError) return scopeError;
  const error = transitionError(wo.status, 'closed');
  if (error) return conflict(error);
  const oldStatus = wo.status;
  wo.status = 'closed';
  wo.updatedAt = nowIso();
  addStatusEvent(wo.id, 'closed', ctx.user.id, 'Заявка закрыта');
  writeAudit(ctx.user.id, 'work_order', id, 'status_change', oldStatus, 'closed');
  releaseEquipment(wo.equipmentId, ctx.user.id);
  return ok(wo, 'Заявка закрыта.');
}

function workOrderCancel(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer', 'master']);
  if (denied) return denied;
  const wo = db.workOrders.find((w) => w.id === id);
  if (!wo) return notFound('Заявка');
  const scopeError = masterWorkshopError(ctx.user, wo.workshopId);
  if (scopeError) return scopeError;
  const error = transitionError(wo.status, 'canceled');
  if (error) return conflict(error);
  const oldStatus = wo.status;
  const reason = str(ctx.body, 'reason');
  wo.status = 'canceled';
  wo.updatedAt = nowIso();
  addStatusEvent(wo.id, 'canceled', ctx.user.id, reason ? 'Отменена: ' + reason : 'Заявка отменена');
  writeAudit(ctx.user.id, 'work_order', id, 'status_change', oldStatus, 'canceled');
  releaseEquipment(wo.equipmentId, ctx.user.id);
  return ok(wo, 'Заявка отменена.');
}

// ============================================================
// Материалы, бригады, пользователи
// ============================================================

function nextMaterialId(): { id: string; code: string } {
  let max = 0;
  for (const material of db.materials) {
    const match = material.id.match(/(\d+)$/);
    if (match) max = Math.max(max, Number(match[1]));
  }
  const suffix = String(max + 1).padStart(3, '0');
  return { id: 'M-' + suffix, code: 'М-' + suffix };
}

function validateMaterialFields(input: Record<string, unknown>, partial: boolean): string[] {
  const invalid: string[] = [];
  if (!partial || 'name' in input) {
    if (typeof input.name !== 'string' || input.name.trim().length < 2) invalid.push('name');
  }
  if (!partial || 'unit' in input) {
    if (typeof input.unit !== 'string' || !input.unit.trim()) invalid.push('unit');
  }
  for (const key of ['quantity', 'minQuantity', 'price']) {
    if (!partial || key in input) {
      const value = input[key];
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) invalid.push(key);
    }
  }
  return invalid;
}

function materialCreate(ctx: AuthedCtx): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer']);
  if (denied) return denied;
  const invalid = validateMaterialFields(ctx.body, false);
  if (invalid.length > 0) return validationError(invalid);
  const { id, code } = nextMaterialId();
  const material: Material = {
    id,
    code,
    name: String(ctx.body.name).trim(),
    unit: String(ctx.body.unit).trim(),
    quantity: Number(ctx.body.quantity),
    minQuantity: Number(ctx.body.minQuantity),
    price: Number(ctx.body.price),
    storagePlace: typeof ctx.body.storagePlace === 'string' && ctx.body.storagePlace.trim()
      ? ctx.body.storagePlace.trim()
      : 'Склад №1',
    supplier: typeof ctx.body.supplier === 'string' ? ctx.body.supplier : undefined,
  };
  db.materials.push(material);
  writeAudit(ctx.user.id, 'material', material.id, 'create', undefined, material.name);
  return ok(material, 'Материал добавлен в справочник.');
}

function materialUpdate(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin', 'engineer']);
  if (denied) return denied;
  const material = db.materials.find((m) => m.id === id);
  if (!material) return notFound('Материал');
  const invalid = validateMaterialFields(ctx.body, true);
  if (invalid.length > 0) return validationError(invalid);
  const before = material.name + ' / остаток ' + material.quantity;
  if (typeof ctx.body.name === 'string') material.name = ctx.body.name.trim();
  if (typeof ctx.body.unit === 'string') material.unit = ctx.body.unit.trim();
  if (typeof ctx.body.quantity === 'number') material.quantity = ctx.body.quantity;
  if (typeof ctx.body.minQuantity === 'number') material.minQuantity = ctx.body.minQuantity;
  if (typeof ctx.body.price === 'number') material.price = ctx.body.price;
  if (typeof ctx.body.storagePlace === 'string') material.storagePlace = ctx.body.storagePlace;
  if (typeof ctx.body.supplier === 'string') material.supplier = ctx.body.supplier;
  writeAudit(ctx.user.id, 'material', material.id, 'update', before, material.name + ' / остаток ' + material.quantity);
  return ok(material, 'Данные материала сохранены.');
}

function materialsList(ctx: AuthedCtx): ApiResponse<unknown> {
  const search = (ctx.query.search ?? '').toLowerCase().trim();
  const lowStock = ctx.query.lowStock === '1' || ctx.query.lowStock === 'true';
  const items = db.materials.filter((m) => {
    if (lowStock && m.quantity > m.minQuantity) return false;
    if (!search) return true;
    return (m.name + ' ' + m.code + ' ' + m.storagePlace).toLowerCase().includes(search);
  });
  return ok(items);
}

function brigadesList(): ApiResponse<unknown> {
  const items = db.brigades.map((brigade) => {
    const workshop = db.workshops.find((w) => w.id === brigade.workshopId);
    const activeOrders = db.workOrders.filter((w) => w.brigadeId === brigade.id && ACTIVE_STATUSES.includes(w.status)).length;
    const members = brigade.memberIds
      .map((id) => db.users.find((u) => u.id === id))
      .filter((u): u is User => Boolean(u));
    return {
      ...brigade,
      workshopName: workshop?.name ?? '',
      activeOrders,
      loadPct: Math.min(100, round((activeOrders / 5) * 100)),
      members,
    };
  });
  return ok(items);
}

function usersList(ctx: AuthedCtx): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin']);
  if (denied) return denied;
  const role = ctx.query.role;
  const search = (ctx.query.search ?? '').toLowerCase().trim();
  const items = db.users.filter((u) => {
    if (role && u.role !== role) return false;
    if (!search) return true;
    return (u.fullName + ' ' + u.email + ' ' + u.position).toLowerCase().includes(search);
  });
  return ok(items);
}

function userUpdate(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const denied = deny(ctx, ['admin']);
  if (denied) return denied;
  const user = db.users.find((u) => u.id === id);
  if (!user) return notFound('Пользователь');
  const hasActive = 'isActive' in ctx.body;
  const hasRole = 'role' in ctx.body;
  if (!hasActive && !hasRole) return validationError(['isActive', 'role']);
  if (hasRole) {
    const role = ctx.body.role;
    const roles: UserRole[] = ['admin', 'manager', 'engineer', 'master', 'brigade_member'];
    if (typeof role !== 'string' || !roles.includes(role as UserRole)) return validationError(['role']);
    if (role !== 'admin' && user.id === ctx.user.id) {
      return conflict('Нельзя снять роль администратора с собственной учётной записи.');
    }
  }
  let isActive: boolean | null = null;
  if (hasActive) {
    isActive = bool(ctx.body, 'isActive');
    if (isActive === null) return validationError(['isActive']);
    if (!isActive && user.id === ctx.user.id) return conflict('Нельзя деактивировать собственную учётную запись.');
  }
  const oldValue = 'isActive=' + user.isActive + ', role=' + user.role;
  if (isActive !== null) user.isActive = isActive;
  if (hasRole) user.role = ctx.body.role as typeof user.role;
  writeAudit(ctx.user.id, 'user', id, 'update', oldValue, 'isActive=' + user.isActive + ', role=' + user.role);
  const message = isActive === false
    ? 'Пользователь деактивирован.'
    : isActive === true
      ? 'Пользователь активирован.'
      : 'Данные пользователя сохранены.';
  return ok(user, message);
}

// ============================================================
// Дашборд
// ============================================================

function currentMonthRange(): DateRange {
  const now = MOCK_NOW;
  return {
    from: new Date(now.getFullYear(), now.getMonth(), 1),
    to: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999),
  };
}

function previousMonthRange(): DateRange {
  const now = MOCK_NOW;
  return {
    from: new Date(now.getFullYear(), now.getMonth() - 1, 1),
    to: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999),
  };
}

function buildViolations(): Violation[] {
  const result: Violation[] = [];
  const push = (kind: Violation['kind'], severity: Violation['severity'], text: string, link: string): void => {
    result.push({ id: 'V-' + (result.length + 1), kind, severity, text, link });
  };
  for (const wo of db.workOrders) {
    if (!isOverdue(wo)) continue;
    const equipment = db.equipment.find((e) => e.id === wo.equipmentId);
    push(
      'overdue_request',
      'critical',
      'Просрочена заявка ' + wo.number + ' · ' + (equipment ? equipment.name + ' ' + equipment.model : wo.equipmentId),
      '/work-orders/' + wo.id,
    );
  }

  for (const wo of db.workOrders) {
    if (!ACTIVE_STATUSES.includes(wo.status) || !wo.plannedEnd) continue;
    const diff = new Date(wo.plannedEnd).getTime() - MOCK_NOW.getTime();
    if (diff > 0 && diff <= 24 * 3600000) {
      const equipment = db.equipment.find((e) => e.id === wo.equipmentId);
      push(
        'expiring_request',
        'warning',
        'Истекает срок заявки ' + wo.number + ' · ' + (equipment ? equipment.name : wo.equipmentId),
        '/work-orders/' + wo.id,
      );
    }
  }

  for (const entry of db.schedule) {
    if (!isScheduleOverdue(entry)) continue;
    const equipment = db.equipment.find((e) => e.id === entry.equipmentId);
    push(
      'overdue_maintenance',
      'warning',
      'Просрочено ТО: ' + entry.equipmentId + ' ' + (equipment?.model ?? '') + ', ' + entry.maintenanceTypeId,
      '/schedule',
    );
  }

  for (const equipment of db.equipment) {
    if (equipment.status === 'decommissioned') continue;
    const done = db.schedule
      .filter((s) => s.equipmentId === equipment.id && s.status === 'done')
      .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));
    const last = done[done.length - 1];
    if (!last) continue;
    const type = db.maintenanceTypes.find((t) => t.id === last.maintenanceTypeId);
    if (!type || type.periodicityDays <= 0) continue;
    const dueTime = new Date(last.plannedDate + 'T12:00:00').getTime() + type.periodicityDays * 86400000;
    if (dueTime < MOCK_NOW.getTime()) {
      push(
        'interval_exceeded',
        'warning',
        'Превышен межремонтный интервал: ' + equipment.id + ' ' + equipment.model,
        '/equipment/' + equipment.id,
      );
    }
  }

  return result.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
    return a.id.localeCompare(b.id);
  }).filter((violation, index, arr) => {
    const duplicate = arr.findIndex((v) => v.kind === violation.kind && v.text === violation.text);
    return duplicate === index;
  });
}

function buildDashboard(): DashboardPayload {
  const month = currentMonthRange();
  const prevMonth = previousMonthRange();
  const today = localDay(MOCK_NOW);
  const monthOrders = db.workOrders.filter((wo) => inRange(wo.createdAt, month));
  const completedMonth = db.workOrders.filter(
    (wo) => (wo.status === 'completed' || wo.status === 'closed') && inRange(wo.actualEnd, month),
  );
  const completedPrev = db.workOrders.filter(
    (wo) => (wo.status === 'completed' || wo.status === 'closed') && inRange(wo.actualEnd, prevMonth),
  );
  const downtimeMonth = completedMonth.reduce((sum, wo) => sum + (wo.downtimeHours ?? 0), 0);
  const downtimePrev = completedPrev.reduce((sum, wo) => sum + (wo.downtimeHours ?? 0), 0);
  const avgDays = average(completedMonth.map(completionDays));
  const avgPrev = average(completedPrev.map(completionDays));
  const dueSchedule = db.schedule.filter((s) => s.plannedDate <= today && s.status !== 'canceled');
  const doneDue = dueSchedule.filter((s) => s.status === 'done').length;
  const monthKey = localDay(MOCK_NOW).slice(0, 7);
  const scheduleMonthPlan = db.schedule.filter((s) => s.plannedDate.startsWith(monthKey)).length;

  const kpis: DashboardPayload['kpis'] = {
    equipmentTotal: db.equipment.length,
    equipmentInRepair: db.equipment.filter((e) => e.status === 'repair').length,
    activeWorkOrders: db.workOrders.filter((wo) => ACTIVE_STATUSES.includes(wo.status)).length,
    overdueWorkOrders: db.workOrders.filter(isOverdue).length,
    completedThisMonth: completedMonth.length,
    completionRatePct: monthOrders.length ? round(Math.min(100, (completedMonth.length / monthOrders.length) * 100)) : 0,
    downtimeHoursMonth: round(downtimeMonth),
    downtimeTrendPct: downtimePrev > 0 ? round(((downtimeMonth - downtimePrev) / downtimePrev) * 100) : 0,
    avgCompletionDays: round(avgDays),
    avgCompletionTrendDays: round(avgDays - avgPrev),
    scheduleCompletionPct: dueSchedule.length ? round((doneDue / dueSchedule.length) * 100) : 0,
    scheduleMonthPlan,
  };

  const statuses: EquipmentStatus[] = ['active', 'repair', 'idle', 'decommissioned'];
  const equipmentStatus: EquipmentStatusSlice[] = statuses.map((status) => ({
    status,
    count: db.equipment.filter((e) => e.status === status).length,
  }));

  const requestsByWorkshop: DashboardPayload['requestsByWorkshop'] = db.workshops.map((workshop) => ({
    workshopId: workshop.id,
    created: monthOrders.filter((wo) => wo.workshopId === workshop.id).length,
    completed: completedMonth.filter((wo) => wo.workshopId === workshop.id).length,
  }));

  const dynamics30d: DashboardPayload['dynamics30d'] = [];
  for (let offset = 29; offset >= 0; offset -= 1) {
    const day = localDay(shiftDate(MOCK_NOW, -offset));
    dynamics30d.push({
      date: day,
      created: db.workOrders.filter((wo) => localDay(wo.createdAt) === day).length,
      completed: db.workOrders.filter((wo) => wo.actualEnd && localDay(wo.actualEnd) === day).length,
    });
  }

  const downtimeSource = completedMonth.length ? completedMonth : db.workOrders.filter((wo) => (wo.downtimeHours ?? 0) > 0);
  const downtimeMap = new Map<string, number>();
  for (const wo of downtimeSource) {
    if (!wo.downtimeHours) continue;
    downtimeMap.set(wo.equipmentId, (downtimeMap.get(wo.equipmentId) ?? 0) + wo.downtimeHours);
  }
  const downtimeTop: DashboardPayload['downtimeTop'] = Array.from(downtimeMap.entries())
    .map(([equipmentId, hours]) => {
      const equipment = db.equipment.find((e) => e.id === equipmentId);
      return { equipmentId, label: equipmentId + ' ' + (equipment?.model ?? ''), hours: round(hours) };
    })
    .sort((a, b) => b.hours - a.hours)
    .slice(0, 5);

  const recentWorkOrders = db.workOrders
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.number.localeCompare(b.number))
    .slice(0, 10);

  return {
    kpis,
    equipmentStatus,
    requestsByWorkshop,
    dynamics30d,
    downtimeTop,
    violations: buildViolations(),
    recentWorkOrders,
  };
}

function dashboardHandler(): ApiResponse<unknown> {
  return ok(buildDashboard());
}

function dashboardViolations(): ApiResponse<unknown> {
  return ok(buildViolations());
}

// ============================================================
// Аналитика
// ============================================================

function analyticsRequestsByStatus(ctx: AuthedCtx): ApiResponse<unknown> {
  const orders = filteredOrders(ctx.query, 'createdAt');
  const total = orders.length;
  const rows: RequestsByStatusRow[] = STATUS_ORDER.map((status) => {
    const list = orders.filter((wo) => wo.status === status);
    return {
      status,
      count: list.length,
      pct: total ? round((list.length / total) * 100) : 0,
      avgDays: round(average(list.map(completionDays))),
    };
  });
  return ok(rows);
}

function analyticsRequestsSlices(ctx: AuthedCtx): ApiResponse<unknown> {
  const group = ctx.query.group ?? 'type';
  if (group !== 'type' && group !== 'priority') return validationError(['group']);
  const orders = filteredOrders(ctx.query, 'createdAt');
  let rows: SliceItem[];
  if (group === 'priority') {
    const keys: Priority[] = ['low', 'medium', 'high', 'critical'];
    rows = keys.map((key) => ({
      label: PRIORITY_LABELS[key],
      value: orders.filter((wo) => wo.priority === key).length,
    }));
  } else {
    const keys: WorkOrderType[] = ['planned', 'current', 'emergency'];
    rows = keys.map((key) => ({
      label: WORK_ORDER_TYPE_LABELS[key],
      value: orders.filter((wo) => wo.type === key).length,
    }));
  }
  return ok(rows);
}

function analyticsDowntime(ctx: AuthedCtx): ApiResponse<unknown> {
  const range = periodRange(ctx.query);
  const orders = db.workOrders.filter(
    (wo) => orderMatchesFilters(wo, ctx.query) && (wo.downtimeHours ?? 0) > 0 && inRange(wo.actualEnd, range),
  );
  const total = orders.reduce((sum, wo) => sum + (wo.downtimeHours ?? 0), 0);
  const dayMap = new Map<string, number>();
  for (const wo of orders) {
    if (!wo.actualEnd) continue;
    const day = localDay(wo.actualEnd);
    dayMap.set(day, (dayMap.get(day) ?? 0) + (wo.downtimeHours ?? 0));
  }
  const dynamics: DowntimeDynamicsPoint[] = [];
  const dayCount = Math.ceil((range.to.getTime() - range.from.getTime()) / 86400000);
  for (let i = 0; i < Math.min(Math.max(dayCount, 1), 120); i += 1) {
    const day = localDay(shiftDate(range.from, i));
    dynamics.push({ date: day, hours: round(dayMap.get(day) ?? 0) });
  }

  const byEquipment = new Map<string, { hours: number; last?: WorkOrder }>();
  for (const wo of orders) {
    const current = byEquipment.get(wo.equipmentId) ?? { hours: 0 };
    current.hours += wo.downtimeHours ?? 0;
    if (!current.last || timeOf(wo.actualEnd) > timeOf(current.last.actualEnd)) current.last = wo;
    byEquipment.set(wo.equipmentId, current);
  }
  const top: DowntimeRow[] = Array.from(byEquipment.entries())
    .map(([equipmentId, data]) => {
      const equipment = db.equipment.find((e) => e.id === equipmentId);
      const last = data.last;
      const reason = last?.reason || (last ? WORK_ORDER_TYPE_LABELS[last.type] : 'Прочее');
      return {
        equipmentId,
        workshopId: equipment?.workshopId ?? '',
        hours: round(data.hours),
        pct: total ? round((data.hours / total) * 100) : 0,
        reason,
      };
    })
    .sort((a, b) => b.hours - a.hours)
    .slice(0, 10);

  return ok({ dynamics, top });
}

function analyticsDowntimeDetail(equipmentId: string): ApiResponse<unknown> {
  const equipment = db.equipment.find((e) => e.id === equipmentId);
  if (!equipment) return notFound('Оборудование');
  const rows: DowntimeDetailRow[] = db.workOrders
    .filter((wo) => wo.equipmentId === equipmentId && (wo.downtimeHours ?? 0) > 0)
    .map((wo) => ({
      workOrderNumber: wo.number,
      date: wo.actualEnd ?? wo.updatedAt,
      hours: round(wo.downtimeHours ?? 0),
      reason: wo.reason || WORK_ORDER_TYPE_LABELS[wo.type],
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
  return ok(rows);
}

function analyticsMaterials(ctx: AuthedCtx): ApiResponse<unknown> {
  const range = periodRange(ctx.query, 'year');
  const groups = new Map<string, { quantity: number; cost: number; numbers: Set<string> }>();
  for (const writeOff of db.writeOffs) {
    if (!inRange(writeOff.createdAt, range)) continue;
    const wo = db.workOrders.find((w) => w.id === writeOff.workOrderId);
    if (!wo || !orderMatchesFilters(wo, ctx.query)) continue;
    if (ctx.query.materialId && writeOff.materialId !== ctx.query.materialId) continue;
    const current = groups.get(writeOff.materialId) ?? { quantity: 0, cost: 0, numbers: new Set<string>() };
    current.quantity += writeOff.quantity;
    current.cost += writeOff.quantity * writeOff.priceAtWriteOff;
    current.numbers.add(wo.number);
    groups.set(writeOff.materialId, current);
  }
  const totalCost = Array.from(groups.values()).reduce((sum, g) => sum + g.cost, 0);
  const rows: MaterialUsageRow[] = Array.from(groups.entries())
    .map(([materialId, data]) => {
      const material = db.materials.find((m) => m.id === materialId);
      return {
        materialId,
        name: material?.name ?? materialId,
        unit: material?.unit ?? '',
        quantity: round(data.quantity, 2),
        cost: round(data.cost, 2),
        budgetPct: totalCost ? round((data.cost / totalCost) * 100) : 0,
        workOrderNumbers: Array.from(data.numbers),
      };
    })
    .sort((a, b) => b.cost - a.cost);
  return ok(rows);
}

function analyticsScheduleCompletion(ctx: AuthedCtx): ApiResponse<unknown> {
  const range = periodRange(ctx.query, 'year');
  const entries = db.schedule.filter((entry) => {
    if (!dayInRange(entry.plannedDate, range)) return false;
    if (entry.status === 'canceled') return false;
    const equipment = db.equipment.find((e) => e.id === entry.equipmentId);
    return matchesWorkshop(equipment?.workshopId ?? '', ctx.query);
  });

  const rows: ScheduleCompletionRow[] = db.maintenanceTypes.map((type) => {
    const list = entries.filter((entry) => entry.maintenanceTypeId === type.id);
    const done = list.filter((entry) => entry.status === 'done').length;
    const overdue = list.filter(isScheduleOverdue).length;
    return {
      maintenanceTypeId: type.id,
      planned: list.length,
      done,
      pct: list.length ? round((done / list.length) * 100) : 0,
      overdue,
    };
  });

  const byWorkshop: WorkshopScheduleCompletion[] = db.workshops
    .filter((workshop) => matchesWorkshop(workshop.id, ctx.query))
    .map((workshop) => {
      const list = entries.filter((entry) => {
        const equipment = db.equipment.find((e) => e.id === entry.equipmentId);
        return equipment?.workshopId === workshop.id;
      });
      const done = list.filter((entry) => entry.status === 'done').length;
      return {
        workshopId: workshop.id,
        planned: list.length,
        done,
        pct: list.length ? round((done / list.length) * 100) : 0,
      };
    });

  const calendar = entries.slice().sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));
  return ok({ rows, byWorkshop, calendar });
}

function analyticsBrigades(ctx: AuthedCtx): ApiResponse<unknown> {
  const range = periodRange(ctx.query, 'year');
  const rows: BrigadeEfficiencyRow[] = db.brigades
    .filter((brigade) => matchesWorkshop(brigade.workshopId ?? '', ctx.query))
    .map((brigade) => {
      const completedList = db.workOrders.filter(
        (wo) =>
          wo.brigadeId === brigade.id &&
          (wo.status === 'completed' || wo.status === 'closed') &&
          inRange(wo.actualEnd, range),
      );
      const active = db.workOrders.filter((wo) => wo.brigadeId === brigade.id && ACTIVE_STATUSES.includes(wo.status));
      const overdue = active.filter(isOverdue).length;
      const avgDays = average(completedList.map(completionDays));
      return {
        brigadeId: brigade.id,
        workshopId: brigade.workshopId ?? '',
        completed: completedList.length,
        avgDays: round(avgDays),
        loadPct: Math.min(100, round((active.length / 5) * 100)),
        overdue,
        rating: Math.max(0, Math.min(5, round(5 - overdue * 0.5 - Math.max(0, avgDays - 2) * 0.2))),
      };
    });
  return ok(rows);
}

// Поиск
// ============================================================

function searchHandler(ctx: AuthedCtx): ApiResponse<unknown> {
  const query = (ctx.query.q ?? '').toLowerCase().trim();
  if (!query) {
    const empty: GlobalSearchResults = { workOrders: [], equipment: [], users: [] };
    return ok(empty);
  }
  const workOrders = db.workOrders
    .filter((wo) => {
      const equipment = db.equipment.find((e) => e.id === wo.equipmentId);
      return (wo.number + ' ' + wo.description + ' ' + (equipment?.name ?? '') + ' ' + (equipment?.model ?? ''))
        .toLowerCase()
        .includes(query);
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5);
  const equipment = db.equipment
    .filter((e) => (e.name + ' ' + e.model + ' ' + e.inventoryNumber).toLowerCase().includes(query))
    .slice(0, 5);
  const users = db.users
    .filter((u) => (u.fullName + ' ' + u.email + ' ' + u.position).toLowerCase().includes(query))
    .slice(0, 5);
  return ok({ workOrders, equipment, users } satisfies GlobalSearchResults);
}

// ============================================================
// Уведомления
// ============================================================

function notificationsList(ctx: AuthedCtx): ApiResponse<unknown> {
  const unreadOnly = ctx.query.unread === '1' || ctx.query.unread === 'true';
  const items = db.notifications
    .filter((notification) => !unreadOnly || !notification.isRead)
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return ok(items);
}

function notificationRead(ctx: AuthedCtx, id: string): ApiResponse<unknown> {
  const notification = db.notifications.find((n) => n.id === id);
  if (!notification) return notFound('Уведомление');
  if (!notification.isRead) {
    notification.isRead = true;
    writeAudit(ctx.user.id, 'notification', id, 'update', 'isRead=false', 'isRead=true');
  }
  return ok(notification, 'Уведомление прочитано.');
}

function notificationsReadAll(ctx: AuthedCtx): ApiResponse<unknown> {
  let updated = 0;
  for (const notification of db.notifications) {
    if (!notification.isRead) {
      notification.isRead = true;
      updated += 1;
    }
  }
  if (updated > 0) writeAudit(ctx.user.id, 'notification', 'all', 'update', 'isRead=false', 'isRead=true');
  return ok({ updated }, 'Все уведомления прочитаны.');
}

// ============================================================
// Экспорт отчётов
// ============================================================

type ExportType = 'requests' | 'downtime' | 'materials' | 'schedule';
type ExportFormat = 'pdf' | 'csv' | 'xlsx';

interface StoredExport {
  type: ExportType;
  format: ExportFormat;
  from?: string;
  to?: string;
  workshopId?: string;
  expiresAt: number;
}

const exportStore = new Map<string, StoredExport>();

function csvEscape(value: string): string {
  if (value.includes(';') || value.includes('"') || value.includes('\n')) {
    return '"' + value.replace(/"/g, '""') + '"';
  }
  return value;
}

/** «2026-03-09» → «09.03.2026» для Excel. */
function csvDay(value: string | Date): string {
  const day = localDay(value);
  const [year, month, date] = day.split('-');
  return date + '.' + month + '.' + year;
}

/** Дробные числа — с запятой, как ожидает русская локаль Excel. */
function csvNumber(value: number): string {
  return String(value).replace('.', ',');
}

function exportDataset(stored: StoredExport): { title: string; header: string[]; rows: string[][] } {
  const inPeriod = (value: string | undefined): boolean => {
    if (!value) return false;
    const day = localDay(value);
    if (stored.from && day < stored.from) return false;
    if (stored.to && day > stored.to) return false;
    return true;
  };
  const workshopOk = (workshopId: string): boolean => !stored.workshopId || stored.workshopId === workshopId;

  if (stored.type === 'requests') {
    const orders = db.workOrders.filter((wo) => inPeriod(wo.createdAt) && workshopOk(wo.workshopId));
    return {
      title: 'Реестр заявок',
      header: ['Номер', 'Оборудование', 'Цех', 'Тип', 'Приоритет', 'Статус', 'Создана', 'План окончания', 'Простой, ч'],
      rows: orders.map((wo) => {
        const equipment = db.equipment.find((e) => e.id === wo.equipmentId);
        return [
          wo.number,
          equipment ? equipment.name + ' ' + equipment.model : wo.equipmentId,
          db.workshops.find((workshop) => workshop.id === wo.workshopId)?.shortName ?? wo.workshopId,
          WORK_ORDER_TYPE_LABELS[wo.type],
          PRIORITY_LABELS[wo.priority],
          WORK_ORDER_STATUS_LABELS[wo.status],
          csvDay(wo.createdAt),
          wo.plannedEnd ? csvDay(wo.plannedEnd) : '',
          wo.downtimeHours != null ? csvNumber(wo.downtimeHours) : '',
        ];
      }),
    };
  }
  if (stored.type === 'downtime') {
    const orders = db.workOrders.filter((wo) => (wo.downtimeHours ?? 0) > 0 && inPeriod(wo.actualEnd) && workshopOk(wo.workshopId));
    return {
      title: 'Простои оборудования',
      header: ['Заявка', 'Оборудование', 'Цех', 'Дата', 'Часы простоя', 'Причина'],
      rows: orders.map((wo) => {
        const equipment = db.equipment.find((e) => e.id === wo.equipmentId);
        return [
          wo.number,
          equipment ? equipment.name + ' ' + equipment.model : wo.equipmentId,
          db.workshops.find((workshop) => workshop.id === wo.workshopId)?.shortName ?? wo.workshopId,
          wo.actualEnd ? csvDay(wo.actualEnd) : '',
          csvNumber(wo.downtimeHours ?? 0),
          wo.reason ?? WORK_ORDER_TYPE_LABELS[wo.type],
        ];
      }),
    };
  }
  if (stored.type === 'materials') {
    const writeOffs = db.writeOffs.filter((w) => {
      if (!inPeriod(w.createdAt)) return false;
      if (!stored.workshopId) return true;
      const wo = db.workOrders.find((order) => order.id === w.workOrderId);
      return wo ? workshopOk(wo.workshopId) : false;
    });
    return {
      title: 'Расход материалов',
      header: ['Материал', 'Количество', 'Ед.', 'Сумма, руб.', 'Заявка'],
      rows: writeOffs.map((w) => {
        const material = db.materials.find((m) => m.id === w.materialId);
        const wo = db.workOrders.find((order) => order.id === w.workOrderId);
        return [
          material?.name ?? w.materialId,
          csvNumber(w.quantity),
          material?.unit ?? '',
          csvNumber(round(w.quantity * w.priceAtWriteOff, 2)),
          wo?.number ?? w.workOrderId,
        ];
      }),
    };
  }
  const entries = db.schedule.filter((entry) => {
    if (stored.from && entry.plannedDate < stored.from) return false;
    if (stored.to && entry.plannedDate > stored.to) return false;
    const equipment = db.equipment.find((e) => e.id === entry.equipmentId);
    return workshopOk(equipment?.workshopId ?? '');
  });
  return {
    title: 'График ТО',
    header: ['Оборудование', 'Вид ТО', 'Плановая дата', 'Статус', 'Бригада'],
    rows: entries.map((entry) => {
      const equipment = db.equipment.find((e) => e.id === entry.equipmentId);
      const brigade = entry.brigadeId ? db.brigades.find((b) => b.id === entry.brigadeId) : undefined;
      return [
        equipment ? equipment.name + ' ' + equipment.model : entry.equipmentId,
        entry.maintenanceTypeId,
        csvDay(entry.plannedDate),
        SCHEDULE_STATUS_LABELS[entry.status],
        brigade?.code ?? '',
      ];
    }),
  };
}

function exportCreate(ctx: AuthedCtx): ApiResponse<unknown> {
  const invalid = requiredFields(ctx.body, ['type', 'format']);
  if (invalid.length) return validationError(invalid);
  const type = str(ctx.body, 'type') as ExportType;
  const format = str(ctx.body, 'format') as ExportFormat;
  if (!['requests', 'downtime', 'materials', 'schedule'].includes(type)) return validationError(['type']);
  if (!['pdf', 'csv', 'xlsx'].includes(format)) return validationError(['format']);
  const from = str(ctx.body, 'from') || undefined;
  const to = str(ctx.body, 'to') || undefined;
  if (from && !isDay(from.slice(0, 10))) return validationError(['from']);
  if (to && !isDay(to.slice(0, 10))) return validationError(['to']);
  const token = 'exp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  const expiresAt = Date.now() + 15000;
  exportStore.set(token, {
    type,
    format,
    from: from ? from.slice(0, 10) : undefined,
    to: to ? to.slice(0, 10) : undefined,
    workshopId: str(ctx.body, 'workshopId') || undefined,
    expiresAt,
  });
  writeAudit(ctx.user.id, 'export', token, 'create', undefined, type + '/' + format);
  const link: ExportLink = { url: '/export/file/' + token, expiresAt: new Date(expiresAt).toISOString() };
  return ok(link, 'Ссылка на отчёт сформирована. Она действует 15 секунд.');
}

async function exportFile(token: string): Promise<ApiResponse<unknown>> {
  const stored = exportStore.get(token);
  if (!stored || Date.now() > stored.expiresAt) {
    exportStore.delete(token);
    return fail('NOT_FOUND', 'Ссылка на файл недействительна или истекла (срок действия — 15 секунд).');
  }
  const dataset = exportDataset(stored);
  const filename = stored.type + '_' + localDay(MOCK_NOW) + '.' + stored.format;
  let content: string;
  let mimeType: string;
  let encoding: 'utf8' | 'base64' = 'utf8';
  let size: number;
  if (stored.format === 'csv') {
    const lines = [dataset.header, ...dataset.rows].map((row) => row.map(csvEscape).join(';'));
    content = '\uFEFF' + lines.join('\r\n');
    mimeType = 'text/csv;charset=utf-8';
    size = new TextEncoder().encode(content).byteLength;
  } else if (stored.format === 'xlsx') {
    // Генератор XLSX подключается только при скачивании Excel-файла.
    const { buildXlsx } = await import('../../utils/xlsx');
    const xlsx = buildXlsx(dataset.title, dataset.header, dataset.rows);
    content = xlsx.contentBase64;
    mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    encoding = 'base64';
    size = xlsx.byteLength;
  } else {
    // Тяжёлый генератор PDF (jsPDF + шрифты) грузится только при скачивании файла.
    const { buildReportPdf } = await import('./reportPdf');
    const pdf = buildReportPdf(dataset, { generatedAt: localDay(MOCK_NOW) });
    content = pdf.contentBase64;
    mimeType = 'application/pdf';
    encoding = 'base64';
    size = pdf.byteLength;
  }
  return ok({ filename, mimeType, content, encoding, size, expiresAt: new Date(stored.expiresAt).toISOString() }, 'Файл сформирован.');
}

// ============================================================
// Маршрутизация
// ============================================================

function routeAuthed(ctx: AuthedCtx): ApiResponse<unknown> {
  const { method, path } = ctx;

  if (method === 'GET' && path === '/auth/me') return ok(ctx.user);

  if (path === '/equipment') {
    if (method === 'GET') return equipmentList(ctx);
    if (method === 'POST') return equipmentCreate(ctx);
  }
  if (method === 'GET' && path === '/equipment/status-summary') return equipmentSummary();
  const equipmentMatch = path.match(/^\/equipment\/([^/]+)$/);
  if (equipmentMatch) {
    const id = decodeURIComponent(equipmentMatch[1]);
    if (method === 'GET') return equipmentDetail(id);
    if (method === 'PUT') return equipmentUpdate(ctx, id);
    if (method === 'DELETE') return equipmentDelete(ctx, id);
  }

  if (path === '/maintenance-types') {
    if (method === 'GET') return maintenanceTypesList(ctx);
    if (method === 'POST') return maintenanceTypeCreate(ctx);
  }
  const typeMatch = path.match(/^\/maintenance-types\/([^/]+)$/);
  if (typeMatch) {
    const id = decodeURIComponent(typeMatch[1]);
    if (method === 'PUT') return maintenanceTypeUpdate(ctx, id);
    if (method === 'DELETE') return maintenanceTypeDelete(ctx, id);
  }

  if (method === 'GET' && path === '/maintenance-schedule/upcoming') return scheduleUpcoming(ctx);
  if (method === 'GET' && path === '/maintenance-schedule/overdue') return scheduleOverdue();
  if (path === '/maintenance-schedule') {
    if (method === 'GET') return scheduleList(ctx);
    if (method === 'POST') return scheduleCreate(ctx);
  }
  const scheduleRequestMatch = path.match(/^\/maintenance-schedule\/([^/]+)\/create-request$/);
  if (method === 'POST' && scheduleRequestMatch) return scheduleCreateRequest(ctx, decodeURIComponent(scheduleRequestMatch[1]));
  const scheduleMatch = path.match(/^\/maintenance-schedule\/([^/]+)$/);
  if (scheduleMatch) {
    const id = decodeURIComponent(scheduleMatch[1]);
    if (method === 'PUT') return scheduleUpdate(ctx, id);
    if (method === 'DELETE') return scheduleDelete(ctx, id);
  }

  if (path === '/work-orders') {
    if (method === 'GET') return workOrdersList(ctx);
    if (method === 'POST') return workOrderCreate(ctx);
  }
  const woActionMatch = path.match(/^\/work-orders\/([^/]+)\/(assign|start|complete|close|cancel)$/);
  if (method === 'POST' && woActionMatch) {
    const id = decodeURIComponent(woActionMatch[1]);
    switch (woActionMatch[2]) {
      case 'assign':
        return workOrderAssign(ctx, id);
      case 'start':
        return workOrderStart(ctx, id);
      case 'complete':
        return workOrderComplete(ctx, id);
      case 'close':
        return workOrderClose(ctx, id);
      case 'cancel':
        return workOrderCancel(ctx, id);
      default:
        break;
    }
  }
  const woMatch = path.match(/^\/work-orders\/([^/]+)$/);
  if (woMatch) {
    const id = decodeURIComponent(woMatch[1]);
    if (method === 'GET') return workOrderDetail(id);
    if (method === 'PUT') return workOrderUpdate(ctx, id);
    if (method === 'DELETE') return workOrderDelete(ctx, id);
  }

  if (path === '/materials') {
    if (method === 'GET') return materialsList(ctx);
    if (method === 'POST') return materialCreate(ctx);
  }
  const materialMatch = path.match(/^\/materials\/([^/]+)$/);
  if (materialMatch) {
    const id = decodeURIComponent(materialMatch[1]);
    if (method === 'PUT') return materialUpdate(ctx, id);
  }
  if (method === 'GET' && path === '/brigades') return brigadesList();

  if (path === '/users') {
    if (method === 'GET') return usersList(ctx);
  }
  const userMatch = path.match(/^\/users\/([^/]+)$/);
  if (method === 'PUT' && userMatch) return userUpdate(ctx, decodeURIComponent(userMatch[1]));

  if (method === 'GET' && path === '/dashboard') return dashboardHandler();
  if (method === 'GET' && path === '/dashboard/violations') return dashboardViolations();
  if (method === 'GET' && path === '/analytics/dashboard') return dashboardHandler();
  if (method === 'GET' && path === '/analytics/requests-by-status') return analyticsRequestsByStatus(ctx);
  if (method === 'GET' && path === '/analytics/requests-slices') return analyticsRequestsSlices(ctx);
  if (method === 'GET' && path === '/analytics/downtime') return analyticsDowntime(ctx);
  const downtimeDetailMatch = path.match(/^\/analytics\/downtime\/([^/]+)$/);
  if (method === 'GET' && downtimeDetailMatch) return analyticsDowntimeDetail(decodeURIComponent(downtimeDetailMatch[1]));
  if (method === 'GET' && path === '/analytics/materials') return analyticsMaterials(ctx);
  if (method === 'GET' && path === '/analytics/schedule-completion') return analyticsScheduleCompletion(ctx);
  if (method === 'GET' && path === '/analytics/brigades') return analyticsBrigades(ctx);

  if (method === 'GET' && path === '/search') return searchHandler(ctx);

  if (method === 'GET' && path === '/notifications') return notificationsList(ctx);
  if (method === 'POST' && path === '/notifications/read-all') return notificationsReadAll(ctx);
  const notificationMatch = path.match(/^\/notifications\/([^/]+)\/read$/);
  if (method === 'POST' && notificationMatch) return notificationRead(ctx, decodeURIComponent(notificationMatch[1]));

  if (method === 'POST' && path === '/export/report') return exportCreate(ctx);

  return fail('NOT_FOUND', 'Маршрут ' + method + ' ' + path + ' не найден.');
}

/** Точка входа обработчиков: публичные маршруты + проверка авторизации */
export async function route(ctx: RequestCtx): Promise<ApiResponse<unknown>> {
  try {
    if (ctx.method === 'POST' && ctx.path === '/auth/login') return authLogin(ctx);
    if (ctx.method === 'POST' && ctx.path === '/auth/refresh') return authRefresh(ctx);
    if (ctx.method === 'POST' && ctx.path === '/auth/logout') return ok(null, 'Вы вышли из системы.');
    const exportMatch = ctx.path.match(/^\/export\/file\/([^/]+)$/);
    if (ctx.method === 'GET' && exportMatch) return await exportFile(decodeURIComponent(exportMatch[1]));
    if (!ctx.user) return fail('UNAUTHORIZED', 'Требуется авторизация. Войдите в систему.');
    return routeAuthed({ ...ctx, user: ctx.user });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return fail('INTERNAL_ERROR', 'Внутренняя ошибка mock-сервера: ' + message);
  }
}
