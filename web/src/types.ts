// ============================================================
// ТОиР-Проф · Веб-клиент · Доменные типы (единый контракт)
// ============================================================

// ---------- Роли и справочники ----------

export type UserRole = 'admin' | 'manager' | 'engineer' | 'master' | 'brigade_member';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Администратор',
  manager: 'Руководитель ТОиР',
  engineer: 'Инженер по ТОиР',
  master: 'Мастер цеха',
  brigade_member: 'Член бригады',
};

export interface Workshop {
  id: string;          // WS-1
  shortName: string;   // Цех №1
  name: string;        // Цех №1 · Механосборочный цех
}

export interface User {
  id: string;
  email: string;
  phone?: string;
  fullName: string;    // Иванов И.И.
  position: string;    // Мастер цеха
  role: UserRole;
  workshopId?: string; // закреплённый цех (для мастера)
  brigadeId?: string;  // бригада (для члена бригады)
  isActive: boolean;
  createdAt: string;   // ISO 8601
}

// ---------- Оборудование ----------

export type EquipmentStatus = 'active' | 'repair' | 'idle' | 'decommissioned';

export const EQUIPMENT_STATUS_LABELS: Record<EquipmentStatus, string> = {
  active: 'В работе',
  repair: 'В ремонте',
  idle: 'В простое',
  decommissioned: 'Выведено',
};

export interface Equipment {
  id: string;                  // EQ-001
  inventoryNumber: string;     // EQ-001
  name: string;                // Токарно-винторезный станок
  model: string;               // 16К20
  factoryNumber?: string;
  commissioningDate: string;   // дата ввода в эксплуатацию (YYYY-MM-DD)
  startDate?: string;          // дата ввода в работу
  workshopId: string;
  location?: string;
  status: EquipmentStatus;
  manufacturer?: string;
  warrantyUntil?: string;
  passportUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EquipmentStatusEvent {
  id: string;
  equipmentId: string;
  status: EquipmentStatus;
  changedAt: string;
  comment?: string;
}

// ---------- Виды ТО и график ----------

export interface MaintenanceType {
  id: string;                // TO-1
  name: string;              // Ежемесячное ТО
  description: string;
  periodicityDays: number;   // 30; 0 — по факту (TP, KR)
  durationHours: number;     // плановая длительность, ч
  requiresStop: boolean;     // требуется ли остановка оборудования
  isActive: boolean;
}

export type ScheduleStatus =
  | 'planned' | 'assigned' | 'in_progress' | 'done' | 'overdue' | 'canceled';

export const SCHEDULE_STATUS_LABELS: Record<ScheduleStatus, string> = {
  planned: 'Запланировано',
  assigned: 'Назначено',
  in_progress: 'Выполняется',
  done: 'Выполнено',
  overdue: 'Просрочено',
  canceled: 'Отменено',
};

export interface MaintenanceScheduleEntry {
  id: string;
  equipmentId: string;
  maintenanceTypeId: string;
  plannedDate: string;       // YYYY-MM-DD
  status: ScheduleStatus;
  brigadeId?: string;
  createdAt: string;
  note?: string;
}

// ---------- Заявки ----------

export type WorkOrderStatus =
  | 'created' | 'assigned' | 'in_progress' | 'awaiting_parts'
  | 'completed' | 'closed' | 'canceled';

export const WORK_ORDER_STATUS_LABELS: Record<WorkOrderStatus, string> = {
  created: 'Создана',
  assigned: 'Назначена',
  in_progress: 'В работе',
  awaiting_parts: 'Ожидает материалов',
  completed: 'Выполнена',
  closed: 'Закрыта',
  canceled: 'Отменена',
};

/** Допустимые переходы статусов заявки (бизнес-логика на сервере) */
export const WORK_ORDER_TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  created: ['assigned', 'canceled'],
  assigned: ['in_progress', 'awaiting_parts', 'canceled'],
  in_progress: ['awaiting_parts', 'completed', 'canceled'],
  awaiting_parts: ['assigned', 'in_progress', 'canceled'],
  completed: ['closed'],
  closed: [],
  canceled: [],
};

export type WorkOrderType = 'planned' | 'emergency' | 'current';
export const WORK_ORDER_TYPE_LABELS: Record<WorkOrderType, string> = {
  planned: 'Плановая',
  emergency: 'Аварийная',
  current: 'Текущая',
};

export type Priority = 'low' | 'medium' | 'high' | 'critical';
export const PRIORITY_LABELS: Record<Priority, string> = {
  low: 'Низкий',
  medium: 'Средний',
  high: 'Высокий',
  critical: 'Критический',
};

export interface WorkOrder {
  id: string;
  number: string;              // Z-2026-0012
  equipmentId: string;
  workshopId: string;
  type: WorkOrderType;
  priority: Priority;
  status: WorkOrderStatus;
  description: string;
  reason?: string;
  brigadeId?: string;
  createdById: string;
  createdAt: string;           // ISO
  plannedStart?: string;
  plannedEnd?: string;
  actualStart?: string;
  actualEnd?: string;
  completionReport?: string;
  downtimeHours?: number;
  scheduleEntryId?: string;    // создана из записи графика ТО
  updatedAt: string;
}

export interface WorkOrderStatusEvent {
  id: string;
  workOrderId: string;
  status: WorkOrderStatus;
  changedById: string;
  changedByName?: string;
  changedAt: string;
  comment?: string;
}

// ---------- Бригады, материалы, аудит ----------

export interface Brigade {
  id: string;                  // BR-1
  leaderId?: string | null;
  code: string;                // Бригада №1
  name: string;
  specialization: string;      // Механики-ремонтники
  workshopId?: string;
  memberIds: string[];
  isActive: boolean;
}

export interface Material {
  id: string;                  // M-001
  code: string;                // М-001
  name: string;                // Масло индустриальное И-20
  unit: string;                // л / кг / шт / м / рул
  quantity: number;            // остаток
  minQuantity: number;         // минимальный остаток
  price: number;               // цена за единицу, ₽
  storagePlace: string;        // Склад №3
  supplier?: string;
}

export interface MaterialWriteOff {
  id: string;
  workOrderId: string;
  materialId: string;
  quantity: number;
  priceAtWriteOff: number;
  createdAt: string;
  comment?: string;
  writtenOffById: string;
}

export interface AuditLogEntry {
  id: string;
  userId: string;
  entityType: string;          // work_order | equipment | schedule …
  entityId: string;
  action: 'create' | 'update' | 'delete' | 'status_change';
  oldValue?: string;
  newValue?: string;
  timestamp: string;
}

export type NotificationSeverity = 'info' | 'warning' | 'critical';

export interface AppNotification {
  id: string;
  type: 'work_order' | 'schedule' | 'equipment' | 'material' | 'system';
  title: string;
  body: string;
  link?: string;               // внутренний маршрут
  isRead: boolean;
  createdAt: string;
  severity: NotificationSeverity;
}

// ---------- Унифицированный ответ API ----------

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  message: string;
  error_code?: string;
  /** Ошибки валидации/строк импорта: [{ field?, row?, message }]. */
  details?: unknown;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

// ---------- Дашборд ----------

export interface DashboardKpis {
  equipmentTotal: number;
  equipmentInRepair: number;
  activeWorkOrders: number;
  overdueWorkOrders: number;
  completedThisMonth: number;
  completionRatePct: number;
  downtimeHoursMonth: number;
  downtimeTrendPct: number;        // минус = улучшение
  avgCompletionDays: number;
  avgCompletionTrendDays: number;  // минус = быстрее
  scheduleCompletionPct: number;
  scheduleMonthPlan: number;
}

export interface EquipmentStatusSlice {
  status: EquipmentStatus;
  count: number;
}

export interface WorkshopRequests {
  workshopId: string;
  created: number;
  completed: number;
}

export interface DailyRequestsPoint {
  date: string;    // YYYY-MM-DD
  created: number;
  completed: number;
}

export interface DowntimeTopItem {
  equipmentId: string;
  label: string;   // «EQ-005 2Е450»
  hours: number;
}

export interface Violation {
  id: string;
  kind: 'overdue_request' | 'expiring_request' | 'interval_exceeded' | 'overdue_maintenance';
  severity: 'critical' | 'warning';
  text: string;
  link: string;    // внутренний маршрут «открыть»
}

export interface DashboardPayload {
  kpis: DashboardKpis;
  equipmentStatus: EquipmentStatusSlice[];
  requestsByWorkshop: WorkshopRequests[];
  dynamics30d: DailyRequestsPoint[];
  downtimeTop: DowntimeTopItem[];
  violations: Violation[];
  recentWorkOrders: WorkOrder[];
}

// ---------- Аналитика ----------

export interface RequestsByStatusRow {
  status: WorkOrderStatus;
  count: number;
  pct: number;
  avgDays: number;
}

export interface SliceItem { label: string; value: number }

export interface DowntimeRow {
  equipmentId: string;
  workshopId: string;
  hours: number;
  pct: number;
  reason: string;  // плановое ТО / авария / нет материалов / прочее
}

export interface DowntimeDynamicsPoint { date: string; hours: number }

export interface DowntimeDetailRow {
  workOrderNumber: string;
  date: string;
  hours: number;
  reason: string;
}

export interface MaterialUsageRow {
  materialId: string;
  name: string;
  unit: string;
  quantity: number;
  cost: number;
  budgetPct: number;
  workOrderNumbers: string[];
}

export interface ScheduleCompletionRow {
  maintenanceTypeId: string;
  planned: number;
  done: number;
  pct: number;
  overdue: number;
}

export interface WorkshopScheduleCompletion {
  workshopId: string;
  planned: number;
  done: number;
  pct: number;
}

export interface BrigadeEfficiencyRow {
  brigadeId: string;
  workshopId: string;
  completed: number;
  avgDays: number;
  loadPct: number;
  overdue: number;
  rating: number;  // 0..5
}

export interface AnalyticsFilters {
  period?: 'day' | 'week' | 'month' | 'quarter' | 'year';
  from?: string;
  to?: string;
  workshopIds?: string[];
  workOrderType?: WorkOrderType | 'all';
  equipmentId?: string;
}

// ---------- Прочее ----------

export interface GlobalSearchResults {
  workOrders: WorkOrder[];
  equipment: Equipment[];
  users: User[];
}

export interface ExportLink {
  /** Относительный путь с /api или /api/v1 либо абсолютный URL. */
  url: string;
  expiresAt: string;   // ISO; для проверки — 15 секунд
  filename?: string;
  mimeType?: string;
  /** Размер файла в байтах. */
  size?: number;
  /** real backend: "binary"; mock отдаёт JSON/base64. */
  downloadMode?: 'binary' | string;
}
