import type {
  AppNotification, AuditLogEntry, Brigade, Equipment, EquipmentStatus, EquipmentStatusEvent,
  MaintenanceScheduleEntry, MaintenanceType, Material, MaterialWriteOff, ScheduleStatus, User,
  WorkOrder, WorkOrderStatus, WorkOrderStatusEvent, WorkOrderType, Priority, Workshop,
} from '../../types';

/** «Сейчас» в mock-мире: реальная дата на момент загрузки демо. */
export const MOCK_NOW = (() => {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  return date;
})();

const SEED_NOW = new Date('2027-03-09T12:00:00');
const SHIFT_MS = MOCK_NOW.getTime() - SEED_NOW.getTime();

const shiftDate = (value: string | number | Date): Date => new Date(new Date(value).getTime() + SHIFT_MS);
const iso = (value: string): string => shiftDate(value).toISOString();
const pad = (n: number): string => String(n).padStart(2, '0');

function toDay(date: Date): string {
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

function shiftDay(day: string, delta: number): string {
  const d = new Date(day + 'T12:00:00');
  d.setDate(d.getDate() + delta);
  return toDay(d);
}

function seedDay(day: string): string {
  return toDay(shiftDate(day + 'T12:00:00'));
}

function shortDay(value: string): string {
  const date = shiftDate(value);
  return pad(date.getDate()) + '.' + pad(date.getMonth() + 1);
}

function shortDateTime(value: string): string {
  const date = shiftDate(value);
  return shortDay(value) + '.' + date.getFullYear() + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

// ---------- Цеха ----------
const workshops: Workshop[] = [
  { id: 'WS-1', shortName: 'Цех №1', name: 'Цех №1 · Механосборочный цех' },
  { id: 'WS-2', shortName: 'Цех №2', name: 'Цех №2 · Сварочно-термический цех' },
  { id: 'WS-3', shortName: 'Цех №3', name: 'Цех №3 · Электротехнический цех' },
];

// ---------- Пользователи ----------
interface UserSeed {
  n: number; email: string; fullName: string; position: string; role: User['role'];
  workshopId?: string; brigadeId?: string;
}
const userSeeds: UserSeed[] = [
  { n: 1, email: 'admin@toir-prof.ru', fullName: 'Администратор системы', position: 'Администратор', role: 'admin' },
  { n: 2, email: 'egorov@toir-prof.ru', fullName: 'Егоров А.А.', position: 'Главный инженер', role: 'manager' },
  { n: 3, email: 'gromov@toir-prof.ru', fullName: 'Громов В.В.', position: 'Начальник РМС', role: 'manager' },
  { n: 4, email: 'belov@toir-prof.ru', fullName: 'Белов И.А.', position: 'Инженер по ТОиР', role: 'engineer' },
  { n: 5, email: 'zaytsev@toir-prof.ru', fullName: 'Зайцев П.Н.', position: 'Инженер по ТОиР', role: 'engineer' },
  { n: 6, email: 'ivanov@toir-prof.ru', fullName: 'Иванов И.И.', position: 'Мастер цеха', role: 'master', workshopId: 'WS-1' },
  { n: 7, email: 'petrov@toir-prof.ru', fullName: 'Петров П.П.', position: 'Мастер цеха', role: 'master', workshopId: 'WS-2' },
  { n: 8, email: 'sidorov@toir-prof.ru', fullName: 'Сидоров С.С.', position: 'Мастер цеха', role: 'master', workshopId: 'WS-3' },
  { n: 9, email: 'kuznetsov@toir-prof.ru', fullName: 'Кузнецов О.М.', position: 'Слесарь-ремонтник', role: 'brigade_member', brigadeId: 'BR-1' },
  { n: 10, email: 'volkov@toir-prof.ru', fullName: 'Волков Д.С.', position: 'Токарь-универсал', role: 'brigade_member', brigadeId: 'BR-1' },
  { n: 11, email: 'morozov@toir-prof.ru', fullName: 'Морозов К.А.', position: 'Электрогазосварщик', role: 'brigade_member', brigadeId: 'BR-2' },
  { n: 12, email: 'lebedev@toir-prof.ru', fullName: 'Лебедев Р.Т.', position: 'Электромонтёр', role: 'brigade_member', brigadeId: 'BR-3' },
];
const users: User[] = userSeeds.map((u) => ({
  id: 'US-' + u.n,
  email: u.email,
  phone: '+7 (495) 740-' + pad(10 + u.n) + '-' + pad(20 + u.n),
  fullName: u.fullName,
  position: u.position,
  role: u.role,
  workshopId: u.workshopId,
  brigadeId: u.brigadeId,
  isActive: true,
  createdAt: iso('2025-' + pad(((u.n - 1) % 9) + 1) + '-15T09:00:00'),
}));

// ---------- Бригады ----------
const brigades: Brigade[] = [
  { id: 'BR-1', code: 'Бригада №1', name: 'Бригада №1 · Механики-ремонтники', specialization: 'Механики-ремонтники', workshopId: 'WS-1', memberIds: ['US-9', 'US-10'], isActive: true },
  { id: 'BR-2', code: 'Бригада №2', name: 'Бригада №2 · Электрики-сварщики', specialization: 'Электрики-сварщики', workshopId: 'WS-2', memberIds: ['US-11'], isActive: true },
  { id: 'BR-3', code: 'Бригада №3', name: 'Бригада №3 · Электромонтёры-схемщики', specialization: 'Электромонтёры-схемщики', workshopId: 'WS-3', memberIds: ['US-12'], isActive: true },
];

// ---------- Оборудование ----------
type EqRow = [string, string, string, string, string, EquipmentStatus, string, string];
const equipmentRows: EqRow[] = [
  ['001', 'Токарно-винторезный станок', '16К20', '2018-03-15', 'WS-1', 'active', 'Станкоимпорт', 'Участок механической обработки'],
  ['002', 'Вертикально-фрезерный станок', '6Р13Ф3', '2019-07-20', 'WS-1', 'active', 'Станкоимпорт', 'Участок механической обработки'],
  ['003', 'Горизонтально-расточной станок', '2М614', '2017-11-10', 'WS-1', 'active', 'Станкоимпорт', 'Участок механической обработки'],
  ['004', 'Круглошлифовальный станок', '3У131М', '2020-04-05', 'WS-1', 'active', 'Станкоимпорт', 'Шлифовальный участок'],
  ['005', 'Координатно-расточной станок', '2Е450', '2016-09-12', 'WS-1', 'repair', 'Станкоимпорт', 'Участок точной обработки'],
  ['006', 'Сварочный автомат', 'АДФ-1000', '2019-02-02', 'WS-2', 'active', 'АО Элкоммаш', 'Сварочный участок'],
  ['007', 'Полуавтомат сварочный', 'ПДГ-500', '2020-05-15', 'WS-2', 'active', 'АО Элкоммаш', 'Сварочный участок'],
  ['008', 'Печь муфельная', 'СНОЛ-1,6.2,5.2,5/9', '2018-08-10', 'WS-2', 'active', 'Термопром', 'Термический участок'],
  ['009', 'Установка ТВЧ-закалки', 'УЗТ-100', '2017-11-20', 'WS-2', 'idle', 'Термопром', 'Термический участок'],
  ['010', 'Сварочный выпрямитель', 'ВДУ-506', '2021-09-05', 'WS-2', 'active', 'АО Элкоммаш', 'Сварочный участок'],
  ['011', 'Трансформатор силовой', 'ТМ-400/10', '2016-01-15', 'WS-3', 'active', 'АО Элкоммаш', 'Электротехнический участок'],
  ['012', 'Частотный преобразователь', 'АИР-132М4', '2019-08-20', 'WS-3', 'active', 'АО Элкоммаш', 'Электротехнический участок'],
  ['013', 'Электродвигатель асинхронный', '4А250М4У3', '2020-03-10', 'WS-3', 'active', 'АО Элкоммаш', 'Электротехнический участок'],
  ['014', 'Высоковольтный вводной шкаф', 'ЯКНО-10', '2018-11-05', 'WS-3', 'repair', 'АО Элкоммаш', 'Подстанция цеха'],
  ['015', 'Система управления конвейером', 'SCADA-2000', '2021-12-12', 'WS-3', 'active', 'АО Элкоммаш', 'Диспетчерская'],
];
const equipment: Equipment[] = equipmentRows.map(([n, name, model, commissioningDate, workshopId, status, manufacturer, location]) => ({
  id: 'EQ-' + n,
  inventoryNumber: 'EQ-' + n,
  name,
  model,
  factoryNumber: 'ФН-' + n + '/' + commissioningDate.slice(0, 4),
  commissioningDate,
  startDate: commissioningDate,
  workshopId,
  location,
  status,
  manufacturer,
  warrantyUntil: shiftDay(commissioningDate, 5 * 365),
  passportUrl: '/files/passports/EQ-' + n + '.pdf',
  createdAt: new Date(commissioningDate + 'T09:00:00').toISOString(),
  updatedAt: new Date(commissioningDate + 'T09:00:00').toISOString(),
}));

// ---------- События статусов оборудования ----------
const equipmentStatusEvents: EquipmentStatusEvent[] = [];
let eseSeq = 0;
function addEqEvent(equipmentId: string, status: EquipmentStatus, changedAt: string, comment: string): void {
  eseSeq += 1;
  equipmentStatusEvents.push({ id: 'ESE-' + eseSeq, equipmentId, status, changedAt, comment });
}
equipment.forEach((eq, idx) => {
  addEqEvent(eq.id, 'active', iso('2026-01-15T09:00:00'), 'Ввод в эксплуатацию, плановый осмотр');
  if (eq.id === 'EQ-005') {
    addEqEvent(eq.id, 'repair', iso('2026-08-03T10:00:00'), 'Текущий ремонт шпиндельного узла');
    addEqEvent(eq.id, 'active', iso('2026-08-18T16:00:00'), 'Ремонт завершён');
    addEqEvent(eq.id, 'repair', iso('2027-02-25T08:30:00'), 'Плановый ремонт');
  } else if (eq.id === 'EQ-009') {
    addEqEvent(eq.id, 'repair', iso('2026-10-05T09:00:00'), 'Замена индуктора');
    addEqEvent(eq.id, 'active', iso('2026-10-20T17:00:00'), 'Возврат в эксплуатацию');
    addEqEvent(eq.id, 'idle', iso('2027-01-30T11:00:00'), 'Ожидание запчастей');
  } else if (eq.id === 'EQ-014') {
    addEqEvent(eq.id, 'repair', iso('2026-11-02T08:00:00'), 'Ревизия высоковольтных ячеек');
    addEqEvent(eq.id, 'active', iso('2026-11-16T18:00:00'), 'Ввод после ревизии');
    addEqEvent(eq.id, 'repair', iso('2027-03-01T07:40:00'), 'Аварийный ремонт');
  } else {
    addEqEvent(eq.id, 'repair', iso('2026-' + pad((idx % 9) + 1) + '-10T09:00:00'), 'Текущий ремонт по графику');
    addEqEvent(eq.id, 'active', iso('2026-' + pad((idx % 9) + 1) + '-12T17:00:00'), 'Ремонт завершён');
  }
});

for (const eq of equipment) {
  const last = equipmentStatusEvents
    .filter((event) => event.equipmentId === eq.id)
    .sort((a, b) => a.changedAt.localeCompare(b.changedAt))
    .pop();
  if (last) eq.updatedAt = last.changedAt;
}

// ---------- Виды ТО ----------
const maintenanceTypes: MaintenanceType[] = [
  { id: 'TO-1', name: 'Ежемесячное ТО', description: 'Осмотр, проверка крепёжных соединений, смазка узлов, контроль уровня масла.', periodicityDays: 30, durationHours: 4, requiresStop: false, isActive: true },
  { id: 'TO-2', name: 'Квартальное ТО', description: 'Плановый осмотр, замена масла, проверка электрооборудования и систем безопасности.', periodicityDays: 90, durationHours: 8, requiresStop: true, isActive: true },
  { id: 'TO-3', name: 'Полугодовое ТО', description: 'Расширенное ТО: ревизия приводов, замена изнашиваемых деталей, диагностика.', periodicityDays: 180, durationHours: 16, requiresStop: true, isActive: true },
  { id: 'TO-4', name: 'Годовое ТО', description: 'Комплексное годовое обслуживание с полной разборкой и дефектовкой узлов.', periodicityDays: 365, durationHours: 32, requiresStop: true, isActive: true },
  { id: 'TP', name: 'Текущий ремонт', description: 'Устранение неисправностей по факту, замена быстроизнашиваемых деталей.', periodicityDays: 0, durationHours: 8, requiresStop: false, isActive: true },
  { id: 'KR', name: 'Капитальный ремонт', description: 'Полный капитальный ремонт с восстановлением базовых деталей и заменой узлов.', periodicityDays: 0, durationHours: 120, requiresStop: true, isActive: true },
];

// ---------- График ТО ----------
type SchRow = [string, string, string, ScheduleStatus, string?];
const scheduleRows: SchRow[] = [
  ['EQ-001', 'TO-2', '2027-01-20', 'done', 'BR-1'],
  ['EQ-002', 'TO-1', '2027-01-25', 'done', 'BR-1'],
  ['EQ-006', 'TO-1', '2027-02-05', 'done', 'BR-2'],
  ['EQ-008', 'TO-2', '2027-02-15', 'done', 'BR-2'],
  ['EQ-001', 'TO-1', '2027-03-10', 'assigned', 'BR-1'],
  ['EQ-011', 'TO-1', '2027-03-20', 'planned', 'BR-3'],
  ['EQ-013', 'TO-2', '2027-03-25', 'planned', 'BR-3'],
  ['EQ-002', 'TO-2', '2027-02-28', 'overdue'],
  ['EQ-003', 'TO-2', '2027-04-05', 'planned', 'BR-1'],
  ['EQ-010', 'TO-1', '2027-04-15', 'planned', 'BR-2'],
  ['EQ-001', 'TO-3', '2027-05-10', 'planned', 'BR-1'],
  ['EQ-008', 'TO-1', '2027-05-20', 'planned', 'BR-2'],
  ['EQ-011', 'TO-2', '2027-06-05', 'planned', 'BR-3'],
  ['EQ-002', 'TO-2', '2027-07-10', 'planned', 'BR-1'],
  ['EQ-006', 'TO-2', '2027-08-15', 'planned', 'BR-2'],
  ['EQ-001', 'TO-1', '2027-09-10', 'planned', 'BR-1'],
  ['EQ-008', 'TO-3', '2027-10-05', 'planned', 'BR-2'],
  ['EQ-011', 'TO-3', '2027-11-10', 'planned', 'BR-3'],
  ['EQ-001', 'TO-4', '2027-12-15', 'planned', 'BR-1'],
  ['EQ-011', 'TO-1', '2027-02-18', 'overdue'],
];
const schedule: MaintenanceScheduleEntry[] = scheduleRows.map(([equipmentId, maintenanceTypeId, plannedDate, status, brigadeId], i) => ({
  id: 'MS-' + (i + 1),
  equipmentId,
  maintenanceTypeId,
  plannedDate: seedDay(plannedDate),
  status,
  brigadeId,
  createdAt: iso(shiftDay(plannedDate, -14) + 'T08:00:00'),
  note: status === 'done' ? 'Выполнено по графику' : status === 'overdue' ? 'Срок выполнения истёк' : undefined,
}));

// ---------- Материалы ----------
const materials: Material[] = [
  { id: 'M-001', code: 'М-001', name: 'Масло индустриальное И-20', unit: 'л', quantity: 200, minQuantity: 50, price: 150, storagePlace: 'Склад №3', supplier: 'ООО «Смазочные материалы»' },
  { id: 'M-002', code: 'М-002', name: 'Смазка Литол-24', unit: 'кг', quantity: 80, minQuantity: 20, price: 320, storagePlace: 'Склад №3', supplier: 'ООО «Смазочные материалы»' },
  { id: 'M-003', code: 'М-003', name: 'Фильтр масляный (16К20)', unit: 'шт', quantity: 15, minQuantity: 5, price: 890, storagePlace: 'Склад №1', supplier: 'Станкоимпорт' },
  { id: 'M-004', code: 'М-004', name: 'Ремень приводной (6Р13Ф3)', unit: 'шт', quantity: 10, minQuantity: 3, price: 1200, storagePlace: 'Склад №1', supplier: 'Станкоимпорт' },
  { id: 'M-005', code: 'М-005', name: 'Подшипник 6-205', unit: 'шт', quantity: 50, minQuantity: 15, price: 850, storagePlace: 'Склад №2', supplier: 'ООО «Подшипник-Сервис»' },
  { id: 'M-006', code: 'М-006', name: 'Электрод сварочный МР-3', unit: 'кг', quantity: 300, minQuantity: 100, price: 210, storagePlace: 'Склад №4', supplier: 'АО Элкоммаш' },
  { id: 'M-007', code: 'М-007', name: 'Провод ПВС 3х2,5', unit: 'м', quantity: 500, minQuantity: 100, price: 65, storagePlace: 'Склад №2', supplier: 'ООО «Кабель-Торг»' },
  { id: 'M-008', code: 'М-008', name: 'Термопара ТХК', unit: 'шт', quantity: 20, minQuantity: 5, price: 1500, storagePlace: 'Склад №2', supplier: 'Термопром' },
  { id: 'M-009', code: 'М-009', name: 'Масло трансформаторное', unit: 'л', quantity: 150, minQuantity: 50, price: 180, storagePlace: 'Склад №3', supplier: 'ООО «Смазочные материалы»' },
  { id: 'M-010', code: 'М-010', name: 'Изолента ПВХ', unit: 'рул', quantity: 30, minQuantity: 10, price: 95, storagePlace: 'Склад №2', supplier: 'ООО «Электроснаб»' },
];

// ---------- Заявки ----------
const eqById = new Map(equipment.map((e) => [e.id, e]));
const addHours = (value: string, hours: number): string => new Date(new Date(value).getTime() + hours * 3600000).toISOString();
const brigadeLeader: Record<string, string> = { 'BR-1': 'US-9', 'BR-2': 'US-11', 'BR-3': 'US-12' };
const WO_PREFIX = 'Z-' + MOCK_NOW.getFullYear() + '-';
const woNumber = (n: number): string => WO_PREFIX + String(n).padStart(4, '0');

interface WoSeed {
  n: number;
  equipmentId: string;
  type: WorkOrderType;
  priority: Priority;
  status: WorkOrderStatus;
  brigadeId?: string;
  createdBy: string;
  createdAt: string;
  plannedStart?: string;
  plannedEnd?: string;
  actualStart?: string;
  actualEnd?: string;
  description: string;
  reason?: string;
  report?: string;
  downtime?: number;
  canceledAt?: string;
  canceledReason?: string;
}

const woSeeds: WoSeed[] = [
  { n: 1, equipmentId: 'EQ-001', type: 'planned', priority: 'medium', status: 'closed', brigadeId: 'BR-1', createdBy: 'US-6', createdAt: iso('2027-01-28T09:10:00'), plannedStart: iso('2027-02-01T09:00:00'), plannedEnd: iso('2027-02-01T15:00:00'), actualStart: iso('2027-02-01T09:00:00'), actualEnd: iso('2027-02-01T15:00:00'), description: 'Плановое ТО-2 станка 16К20: замена масла, проверка крепёжных соединений.', reason: 'График ТО', report: 'ТО выполнено в полном объёме, замечаний нет.', downtime: 6 },
  { n: 2, equipmentId: 'EQ-005', type: 'emergency', priority: 'high', status: 'closed', brigadeId: 'BR-1', createdBy: 'US-6', createdAt: iso('2027-02-02T08:20:00'), plannedStart: iso('2027-02-03T08:00:00'), plannedEnd: iso('2027-02-04T20:00:00'), actualStart: iso('2027-02-03T08:00:00'), actualEnd: iso('2027-02-04T20:00:00'), description: 'Стук в шпиндельном узле, повышенная вибрация при растачивании.', reason: 'Износ подшипников шпинделя', report: 'Заменены подшипники, отрегулирован шпиндель.', downtime: 12 },
  { n: 3, equipmentId: 'EQ-006', type: 'current', priority: 'medium', status: 'closed', brigadeId: 'BR-2', createdBy: 'US-7', createdAt: iso('2027-02-05T10:00:00'), plannedStart: iso('2027-02-06T09:00:00'), plannedEnd: iso('2027-02-07T17:00:00'), actualStart: iso('2027-02-06T09:00:00'), actualEnd: iso('2027-02-07T17:00:00'), description: 'Нестабильное горение дуги сварочного автомата.', reason: 'Износ токоподводящих наконечников', report: 'Заменены наконечники, отрегулирован режим сварки.', downtime: 8 },
  { n: 4, equipmentId: 'EQ-007', type: 'planned', priority: 'high', status: 'assigned', brigadeId: 'BR-2', createdBy: 'US-7', createdAt: iso('2027-02-20T09:30:00'), plannedStart: iso('2027-02-22T09:00:00'), plannedEnd: iso('2027-03-05T17:00:00'), description: 'Замена сварочных кабелей и проверка подающего механизма полуавтомата.', reason: 'Трещины изоляции кабелей', },
  { n: 5, equipmentId: 'EQ-008', type: 'current', priority: 'high', status: 'closed', brigadeId: 'BR-2', createdBy: 'US-7', createdAt: iso('2027-02-08T11:00:00'), plannedStart: iso('2027-02-09T08:00:00'), plannedEnd: iso('2027-02-10T18:00:00'), actualStart: iso('2027-02-09T08:00:00'), actualEnd: iso('2027-02-10T18:00:00'), description: 'Печь не выходит на рабочую температуру, погрешность термопары.', reason: 'Деградация термопары', report: 'Термопара заменена, печь откалибрована.', downtime: 10 },
  { n: 6, equipmentId: 'EQ-011', type: 'planned', priority: 'medium', status: 'closed', brigadeId: 'BR-3', createdBy: 'US-8', createdAt: iso('2027-02-10T09:00:00'), plannedStart: iso('2027-02-12T09:00:00'), plannedEnd: iso('2027-02-12T13:00:00'), actualStart: iso('2027-02-12T09:00:00'), actualEnd: iso('2027-02-12T13:00:00'), description: 'Плановое ТО трансформатора: отбор пробы масла, проверка вводов.', reason: 'График ТО', report: 'Масло долито, вводы проверены.', downtime: 4 },
  { n: 7, equipmentId: 'EQ-013', type: 'emergency', priority: 'critical', status: 'closed', brigadeId: 'BR-3', createdBy: 'US-8', createdAt: iso('2027-02-14T07:10:00'), plannedStart: iso('2027-02-14T08:00:00'), plannedEnd: iso('2027-02-15T19:00:00'), actualStart: iso('2027-02-14T08:00:00'), actualEnd: iso('2027-02-15T19:00:00'), description: 'Перегрев электродвигателя, сработала тепловая защита.', reason: 'Износ подшипников и загрязнение обмотки', report: 'Подшипники заменены, обмотка продута.', downtime: 12 },
  { n: 8, equipmentId: 'EQ-002', type: 'planned', priority: 'low', status: 'closed', brigadeId: 'BR-1', createdBy: 'US-4', createdAt: iso('2027-02-16T10:00:00'), plannedStart: iso('2027-02-18T09:00:00'), plannedEnd: iso('2027-02-18T12:00:00'), actualStart: iso('2027-02-18T09:00:00'), actualEnd: iso('2027-02-18T12:00:00'), description: 'Ежемесячное ТО вертикально-фрезерного станка.', reason: 'График ТО', report: 'ТО выполнено, заменён масляный фильтр.', downtime: 3 },
  { n: 9, equipmentId: 'EQ-003', type: 'current', priority: 'medium', status: 'closed', brigadeId: 'BR-1', createdBy: 'US-6', createdAt: iso('2027-02-22T09:00:00'), plannedStart: iso('2027-02-23T09:00:00'), plannedEnd: iso('2027-02-24T16:00:00'), actualStart: iso('2027-02-23T09:00:00'), actualEnd: iso('2027-02-24T16:00:00'), description: 'Повышенный люфт стола горизонтально-расточного станка.', reason: 'Износ направляющих', report: 'Люфт устранён, направляющие отрегулированы.', downtime: 7 },
  { n: 10, equipmentId: 'EQ-005', type: 'emergency', priority: 'critical', status: 'completed', brigadeId: 'BR-1', createdBy: 'US-6', createdAt: iso('2027-03-03T08:00:00'), plannedStart: iso('2027-03-03T08:30:00'), plannedEnd: iso('2027-03-05T17:00:00'), actualStart: iso('2027-03-03T08:30:00'), actualEnd: iso('2027-03-05T16:00:00'), description: 'Аварийный останов координатно-расточного станка, заклинивание привода подачи.', reason: 'Разрушение подшипника привода', report: 'Привод восстановлен, подшипники заменены, станок проверен на холостом ходу.', downtime: 10 },
  { n: 11, equipmentId: 'EQ-002', type: 'planned', priority: 'high', status: 'assigned', brigadeId: 'BR-1', createdBy: 'US-4', createdAt: iso('2027-03-08T09:15:00'), plannedStart: iso('2027-03-09T08:00:00'), plannedEnd: iso('2027-03-11T12:00:00'), description: 'Плановое ТО-1: проверка геометрии, замена масла и фильтров.', reason: 'График ТО, приближается межремонтный интервал', },
  { n: 12, equipmentId: 'EQ-001', type: 'emergency', priority: 'critical', status: 'in_progress', brigadeId: 'BR-1', createdBy: 'US-6', createdAt: iso('2027-03-09T08:10:00'), plannedStart: iso('2027-03-09T10:00:00'), plannedEnd: iso('2027-03-10T17:00:00'), actualStart: iso('2027-03-09T10:00:00'), description: 'При работе станка 16К20 оборвался ремень привода, заклинило шпиндель. Требуется замена ремня и ревизия шпинделя', reason: 'Износ ремня, превышение срока эксплуатации на 20%' },
  { n: 13, equipmentId: 'EQ-009', type: 'current', priority: 'high', status: 'completed', brigadeId: 'BR-2', createdBy: 'US-5', createdAt: iso('2027-02-26T10:00:00'), plannedStart: iso('2027-03-06T09:00:00'), plannedEnd: iso('2027-03-07T18:00:00'), actualStart: iso('2027-03-06T09:00:00'), actualEnd: iso('2027-03-07T18:00:00'), description: 'Замена индуктора установки ТВЧ, проверка системы охлаждения.', reason: 'Прогар индуктора', report: 'Индуктор заменён, охлаждение проверено. Ожидается поставка подшипников для узла закалки.', downtime: 8 },
  { n: 14, equipmentId: 'EQ-015', type: 'planned', priority: 'medium', status: 'closed', brigadeId: 'BR-3', createdBy: 'US-8', createdAt: iso('2027-02-25T09:00:00'), plannedStart: iso('2027-02-26T09:00:00'), plannedEnd: iso('2027-02-27T14:00:00'), actualStart: iso('2027-02-26T09:00:00'), actualEnd: iso('2027-02-27T14:00:00'), description: 'Регламентное обслуживание SCADA-2000: резервное копирование, проверка датчиков.', reason: 'График ТО', report: 'Резервная копия создана, датчики откалиброваны.', downtime: 5 },
  { n: 15, equipmentId: 'EQ-006', type: 'planned', priority: 'medium', status: 'assigned', brigadeId: 'BR-2', createdBy: 'US-7', createdAt: iso('2027-03-07T10:30:00'), plannedStart: iso('2027-03-11T09:00:00'), plannedEnd: iso('2027-03-12T17:00:00'), description: 'Плановое ТО сварочного автомата АДФ-1000.', reason: 'График ТО' },
  { n: 16, equipmentId: 'EQ-014', type: 'emergency', priority: 'critical', status: 'in_progress', brigadeId: 'BR-3', createdBy: 'US-8', createdAt: iso('2027-03-01T07:30:00'), plannedStart: iso('2027-03-01T08:00:00'), plannedEnd: iso('2027-03-10T18:00:00'), actualStart: iso('2027-03-01T08:00:00'), description: 'Аварийное отключение высоковольтного вводного шкафа, повреждение изолятора.', reason: 'Перекрытие изоляции', },
  { n: 17, equipmentId: 'EQ-010', type: 'emergency', priority: 'high', status: 'completed', brigadeId: 'BR-2', createdBy: 'US-7', createdAt: iso('2027-03-01T09:00:00'), plannedStart: iso('2027-03-01T10:00:00'), plannedEnd: iso('2027-03-02T18:00:00'), actualStart: iso('2027-03-01T10:00:00'), actualEnd: iso('2027-03-02T18:00:00'), description: 'Сварочный выпрямитель не держит ток, слышен гул трансформатора.', reason: 'Межвитковое замыкание', report: 'Проведена перемотка, заменены подшипники вентилятора.', downtime: 9 },
  { n: 18, equipmentId: 'EQ-009', type: 'current', priority: 'high', status: 'awaiting_parts', brigadeId: 'BR-2', createdBy: 'US-5', createdAt: iso('2027-01-31T09:00:00'), plannedStart: iso('2027-02-01T09:00:00'), plannedEnd: iso('2027-02-10T18:00:00'), actualStart: iso('2027-02-01T09:00:00'), description: 'Замена подшипников узла закалки установки ТВЧ.', reason: 'Ожидание поставки подшипников' },
  { n: 19, equipmentId: 'EQ-005', type: 'emergency', priority: 'critical', status: 'in_progress', brigadeId: 'BR-1', createdBy: 'US-6', createdAt: iso('2027-03-06T10:00:00'), plannedStart: iso('2027-03-07T09:00:00'), plannedEnd: iso('2027-03-12T18:00:00'), actualStart: iso('2027-03-07T09:00:00'), description: 'Плановый ремонт координатно-расточного станка: ревизия шпиндельного узла.', reason: 'Плановый ремонт', },
  { n: 20, equipmentId: 'EQ-013', type: 'planned', priority: 'medium', status: 'assigned', brigadeId: 'BR-3', createdBy: 'US-4', createdAt: iso('2027-03-08T14:00:00'), plannedStart: iso('2027-03-24T09:00:00'), plannedEnd: iso('2027-03-25T17:00:00'), description: 'Квартальное ТО электродвигателя: проверка изоляции, смазка подшипников.', reason: 'График ТО' },
  { n: 21, equipmentId: 'EQ-011', type: 'current', priority: 'high', status: 'in_progress', brigadeId: 'BR-3', createdBy: 'US-8', createdAt: iso('2027-03-08T08:00:00'), plannedStart: iso('2027-03-09T09:00:00'), plannedEnd: iso('2027-03-10T10:00:00'), actualStart: iso('2027-03-09T09:00:00'), description: 'Контроль состояния трансформатора, замена уплотнений и долив масла.', reason: 'Превышен межремонтный интервал' },
  { n: 22, equipmentId: 'EQ-008', type: 'planned', priority: 'low', status: 'created', createdBy: 'US-4', createdAt: iso('2027-03-09T10:00:00'), plannedStart: iso('2027-03-12T09:00:00'), plannedEnd: iso('2027-03-13T17:00:00'), description: 'Плановое ТО муфельной печи: проверка футеровки и термопары.', reason: 'График ТО' },
  { n: 23, equipmentId: 'EQ-004', type: 'planned', priority: 'low', status: 'canceled', brigadeId: 'BR-1', createdBy: 'US-6', createdAt: iso('2027-03-06T09:00:00'), plannedStart: iso('2027-03-07T09:00:00'), plannedEnd: iso('2027-03-07T13:00:00'), description: 'Замена СОЖ и промывка системы круглошлифовального станка.', reason: 'Загрязнение СОЖ', canceledAt: iso('2027-03-07T08:00:00'), canceledReason: 'Отменена: неисправность устранена силами цеха' },
  { n: 24, equipmentId: 'EQ-012', type: 'current', priority: 'medium', status: 'created', createdBy: 'US-8', createdAt: iso('2027-03-09T11:00:00'), plannedStart: iso('2027-03-11T09:00:00'), plannedEnd: iso('2027-03-14T17:00:00'), description: 'Проверка частотного преобразователя, диагностика ошибок при разгоне.', reason: 'Периодические сбои при пуске' },
  { n: 25, equipmentId: 'EQ-003', type: 'planned', priority: 'medium', status: 'created', createdBy: 'US-4', createdAt: iso('2027-03-09T11:30:00'), plannedStart: iso('2027-03-17T09:00:00'), plannedEnd: iso('2027-03-18T17:00:00'), description: 'Квартальное ТО горизонтально-расточного станка.', reason: 'График ТО' },
  { n: 26, equipmentId: 'EQ-015', type: 'current', priority: 'low', status: 'created', createdBy: 'US-8', createdAt: iso('2027-03-09T11:45:00'), plannedStart: iso('2027-03-19T09:00:00'), plannedEnd: iso('2027-03-20T13:00:00'), description: 'Обновление конфигурации SCADA, проверка резервных каналов связи.', reason: 'Плановое обновление' },
];

const workOrderEvents: WorkOrderStatusEvent[] = [];
let woeSeq = 0;
function pushEvent(workOrderId: string, status: WorkOrderStatus, changedById: string, changedAt: string, comment: string): void {
  woeSeq += 1;
  workOrderEvents.push({ id: 'WOE-' + woeSeq, workOrderId, status, changedById, changedAt, comment });
}

const workOrders: WorkOrder[] = woSeeds.map((s) => {
  const id = woNumber(s.n);
  const eq = eqById.get(s.equipmentId);
  const leader = s.brigadeId ? brigadeLeader[s.brigadeId] : s.createdBy;
  const preferredAssignedAt = s.actualStart ? addHours(s.actualStart, -2) : addHours(s.createdAt, 2);
  const assignedAt = new Date(
    Math.max(new Date(preferredAssignedAt).getTime(), new Date(s.createdAt).getTime() + 10 * 60000),
  ).toISOString();
  pushEvent(id, 'created', s.createdBy, s.createdAt, 'Заявка создана');
  if (s.status !== 'created') {
    pushEvent(id, 'assigned', s.createdBy, assignedAt, 'Назначена ' + (s.brigadeId ? (brigades.find((b) => b.id === s.brigadeId)?.code ?? 'бригаде') : 'исполнителю'));
  }
  if (s.actualStart) pushEvent(id, 'in_progress', leader, s.actualStart, 'Начало работ');
  if (s.status === 'awaiting_parts') pushEvent(id, 'awaiting_parts', leader, addHours(s.actualStart ?? s.createdAt, 4), 'Ожидание поставки материалов');
  if ((s.status === 'completed' || s.status === 'closed') && s.actualEnd) pushEvent(id, 'completed', leader, s.actualEnd, 'Завершена: отчёт приложен');
  if (s.status === 'closed' && s.actualEnd) pushEvent(id, 'closed', s.createdBy, addHours(s.actualEnd, 3), 'Заявка закрыта мастером');
  if (s.status === 'canceled' && s.canceledAt) pushEvent(id, 'canceled', s.createdBy, s.canceledAt, s.canceledReason ?? 'Заявка отменена');
  const lastEvent = workOrderEvents.filter((e) => e.workOrderId === id).reduce((max, e) => (e.changedAt > max ? e.changedAt : max), s.createdAt);
  return {
    id,
    number: id,
    equipmentId: s.equipmentId,
    workshopId: eq?.workshopId ?? 'WS-1',
    type: s.type,
    priority: s.priority,
    status: s.status,
    description: s.description,
    reason: s.reason,
    brigadeId: s.brigadeId,
    createdById: s.createdBy,
    createdAt: s.createdAt,
    plannedStart: s.plannedStart,
    plannedEnd: s.plannedEnd,
    actualStart: s.actualStart,
    actualEnd: s.actualEnd,
    completionReport: s.report,
    downtimeHours: s.downtime,
    updatedAt: lastEvent,
  };
});

// ---------- Списания материалов ----------
const writeOffRows: Array<[number, string, number]> = [
  [1, 'M-001', 10], [1, 'M-003', 1], [1, 'M-005', 4],
  [2, 'M-005', 6], [2, 'M-001', 15],
  [3, 'M-006', 12], [3, 'M-001', 20],
  [5, 'M-008', 2], [5, 'M-007', 20], [5, 'M-001', 12],
  [6, 'M-009', 20], [6, 'M-002', 2], [6, 'M-001', 10],
  [7, 'M-005', 4], [7, 'M-010', 3], [7, 'M-001', 6],
  [8, 'M-001', 8], [8, 'M-003', 1], [8, 'M-005', 2],
  [9, 'M-004', 2], [9, 'M-001', 10], [9, 'M-005', 2],
  [10, 'M-005', 8], [10, 'M-001', 12],
  [13, 'M-008', 2], [13, 'M-007', 30], [13, 'M-001', 15], [13, 'M-005', 10],
  [14, 'M-010', 2], [14, 'M-007', 15], [14, 'M-001', 18], [14, 'M-005', 2],
  [17, 'M-006', 8], [17, 'M-005', 2], [17, 'M-001', 9],
];
const materialById = new Map(materials.map((m) => [m.id, m]));
const woByNumber = new Map(workOrders.map((w) => [w.number, w]));
const writeOffs: MaterialWriteOff[] = writeOffRows.map(([n, materialId, quantity], i) => {
  const wo = woByNumber.get(woNumber(n));
  const material = materialById.get(materialId);
  return {
    id: 'MR-' + (i + 1),
    workOrderId: wo?.id ?? woNumber(n),
    materialId,
    quantity,
    priceAtWriteOff: material?.price ?? 0,
    createdAt: wo?.actualEnd ?? wo?.updatedAt ?? MOCK_NOW.toISOString(),
    comment: 'Списание по заявке ' + (wo?.number ?? ''),
    writtenOffById: wo?.brigadeId ? (brigadeLeader[wo.brigadeId] ?? 'US-9') : 'US-9',
  };
});

// ---------- Уведомления ----------
const notifications: AppNotification[] = [
  { id: 'NF-1', type: 'work_order', title: 'Новая заявка ' + woNumber(12), body: 'Аварийная заявка по станку EQ-001 16К20, приоритет критический.', link: '/work-orders/' + woNumber(12), isRead: false, createdAt: iso('2027-03-09T09:10:00'), severity: 'critical' },
  { id: 'NF-2', type: 'work_order', title: 'Изменён срок ' + woNumber(11), body: 'Перенос срока выполнения на ' + shortDateTime('2027-03-11T12:00:00') + '.', link: '/work-orders/' + woNumber(11), isRead: false, createdAt: iso('2027-03-09T09:00:00'), severity: 'info' },
  { id: 'NF-3', type: 'schedule', title: 'Просрочено ТО: EQ-002 6Р13Ф3, TO-2', body: 'Запись графика от ' + shortDateTime('2027-02-28T12:00:00') + ' не выполнена.', link: '/schedule', isRead: false, createdAt: iso('2027-03-09T08:30:00'), severity: 'warning' },
  { id: 'NF-4', type: 'work_order', title: 'Просрочена заявка ' + woNumber(4), body: 'Срок выполнения истёк ' + shortDateTime('2027-03-05T12:00:00') + ', статус «Назначена».', link: '/work-orders/' + woNumber(4), isRead: false, createdAt: iso('2027-03-08T18:00:00'), severity: 'critical' },
  { id: 'NF-5', type: 'material', title: 'Низкий остаток: Ремень приводной (6Р13Ф3)', body: 'Остаток 10 шт при минимальном 3 шт. Проверьте потребность по аварийным заявкам.', link: '/references', isRead: true, createdAt: iso('2027-03-07T12:00:00'), severity: 'warning' },
  { id: 'NF-6', type: 'work_order', title: 'Заявка ' + woNumber(10) + ' выполнена, требует закрытия', body: 'Работы завершены, отчёт приложен. Ожидает закрытия мастером.', link: '/work-orders/' + woNumber(10), isRead: true, createdAt: iso('2027-03-06T17:00:00'), severity: 'info' },
  { id: 'NF-7', type: 'equipment', title: 'Превышен межремонтный интервал: EQ-011 ТМ-400', body: 'Последнее ТО не выполнено в срок, требуется внеплановая проверка.', link: '/equipment/EQ-011', isRead: false, createdAt: iso('2027-03-05T10:00:00'), severity: 'warning' },
];

// ---------- Аудит ----------
const audit: AuditLogEntry[] = [];
let auditSeq = 0;
function addAudit(
  userId: string, entityType: string, entityId: string, action: AuditLogEntry['action'],
  timestamp: string, oldValue?: string, newValue?: string,
): void {
  auditSeq += 1;
  audit.push({ id: 'AU-' + auditSeq, userId, entityType, entityId, action, oldValue, newValue, timestamp });
}

addAudit('US-6', 'work_order', woNumber(12), 'create', iso('2027-03-09T08:10:00'), undefined, 'status=created');
addAudit('US-6', 'work_order', woNumber(12), 'status_change', iso('2027-03-09T08:20:00'), 'created', 'assigned');
addAudit('US-9', 'work_order', woNumber(12), 'status_change', iso('2027-03-09T10:00:00'), 'assigned', 'in_progress');
addAudit('US-4', 'work_order', woNumber(11), 'update', iso('2027-03-08T16:40:00'), 'plannedEnd=' + iso('2027-03-10T12:00:00'), 'plannedEnd=' + iso('2027-03-11T12:00:00'));
addAudit('US-6', 'work_order', woNumber(4), 'status_change', iso('2027-02-21T09:00:00'), 'created', 'assigned');
addAudit('US-7', 'work_order', woNumber(10), 'status_change', iso('2027-03-05T16:00:00'), 'in_progress', 'completed');
addAudit('US-8', 'work_order', woNumber(14), 'status_change', iso('2027-02-27T17:00:00'), 'completed', 'closed');
addAudit('US-6', 'work_order', woNumber(23), 'status_change', iso('2027-03-07T08:00:00'), 'assigned', 'canceled');
addAudit('US-8', 'equipment', 'EQ-005', 'status_change', iso('2027-02-25T08:30:00'), 'active', 'repair');
addAudit('US-8', 'equipment', 'EQ-014', 'status_change', iso('2027-03-01T07:40:00'), 'active', 'repair');
addAudit('US-7', 'equipment', 'EQ-009', 'status_change', iso('2027-01-30T11:00:00'), 'active', 'idle');
addAudit('US-4', 'equipment', 'EQ-001', 'update', iso('2027-02-10T10:00:00'), 'location=Участок механической обработки', 'location=Участок механической обработки, место 3');
addAudit('US-4', 'equipment', 'EQ-015', 'create', iso('2026-12-20T09:00:00'), undefined, 'status=active');
addAudit('US-4', 'schedule', 'MS-5', 'status_change', iso('2027-03-08T09:00:00'), 'planned', 'assigned');
addAudit('US-5', 'schedule', 'MS-20', 'create', iso('2027-02-04T08:00:00'), undefined, 'status=overdue');
addAudit('US-4', 'schedule', 'MS-8', 'update', iso('2027-02-20T10:00:00'), 'plannedDate=' + seedDay('2027-03-05'), 'plannedDate=' + seedDay('2027-02-28'));
addAudit('US-9', 'schedule', 'MS-1', 'status_change', iso('2027-01-20T15:00:00'), 'assigned', 'done');
addAudit('US-7', 'material', 'M-004', 'update', iso('2027-03-07T11:00:00'), 'quantity=12', 'quantity=10');
addAudit('US-4', 'material', 'M-001', 'update', iso('2027-03-01T09:00:00'), 'quantity=240', 'quantity=200');
addAudit('US-5', 'material', 'M-005', 'update', iso('2027-02-15T14:00:00'), 'minQuantity=10', 'minQuantity=15');
addAudit('US-4', 'material', 'M-006', 'update', iso('2027-02-01T10:00:00'), 'price=200', 'price=210');

// ---------- Экспорт ----------
export const SEED = {
  workshops,
  users,
  brigades,
  equipment,
  equipmentStatusEvents,
  maintenanceTypes,
  schedule,
  workOrders,
  workOrderEvents,
  materials,
  writeOffs,
  notifications,
  audit,
};
