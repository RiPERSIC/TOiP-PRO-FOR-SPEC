import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockDispatch } from './index';
import { db } from './db';
import type {
  DashboardPayload,
  DowntimeRow,
  ExportLink,
  MaintenanceScheduleEntry,
  Paginated,
  WorkOrder,
} from '../../types';
import { loginAs, resetMockDb } from '../../test/mockTestUtils';
import { MOCK_NOW } from './seed';
import { TODAY_DAY } from '../../utils/demoClock';

const YEAR = MOCK_NOW.getFullYear();

/** День, отстоящий от сегодняшнего на delta дней. */
function dayOffset(delta: number): string {
  const date = new Date(TODAY_DAY + 'T12:00:00');
  date.setDate(date.getDate() + delta);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

interface WorkOrderDetailPayload {
  workOrder: WorkOrder;
  timeline: Array<{ status: string; changedAt: string }>;
  materials: Array<{ materialId: string; quantity: number }>;
}

interface ExportFilePayload {
  filename: string;
  mimeType: string;
  content: string;
  encoding?: 'utf8' | 'base64';
  size: number;
  expiresAt: string;
}

interface DowntimePayload {
  dynamics: Array<{ date: string; hours: number }>;
  top: DowntimeRow[];
}

const newOrderBody = (equipmentId = 'EQ-003') => ({
  equipmentId,
  type: 'current' as const,
  priority: 'medium' as const,
  description: 'Тестовая заявка для проверки бизнес-правил mock-API',
});

async function createOrder(equipmentId = 'EQ-003'): Promise<WorkOrder> {
  const response = await mockDispatch<WorkOrder>('POST', '/work-orders', {}, newOrderBody(equipmentId));
  expect(response.success, response.message).toBe(true);
  return response.data!;
}

async function act(id: string, action: string, body: unknown = {}): Promise<WorkOrder> {
  const response = await mockDispatch<WorkOrder>('POST', `/work-orders/${id}/${action}`, {}, body);
  expect(response.success, response.message).toBe(true);
  return response.data!;
}

describe('бизнес-правила mock-API', () => {
  beforeEach(async () => {
    resetMockDb();
    localStorage.clear();
    await loginAs();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('создаёт заявку с уникальным номером Z-ГГГГ-NNNN', async () => {
    const first = await createOrder('EQ-001');
    const second = await createOrder('EQ-001');

    expect(first.number).toMatch(new RegExp('^Z-' + YEAR + '-\\d{4}$'));
    expect(second.number).toMatch(new RegExp('^Z-' + YEAR + '-\\d{4}$'));
    expect(second.number).not.toBe(first.number);
    expect(first.status).toBe('created');
    expect(first.id).toBe(first.number);
  });

  it('полный жизненный цикл: created → assigned → in_progress → completed → closed', async () => {
    const order = await createOrder('EQ-003');
    const stockBefore = db.materials.find((material) => material.id === 'M-005')!.quantity;

    const assigned = await act(order.id, 'assign', { brigadeId: 'BR-1' });
    expect(assigned.status).toBe('assigned');
    expect(assigned.brigadeId).toBe('BR-1');

    const started = await act(order.id, 'start');
    expect(started.status).toBe('in_progress');
    expect(started.actualStart).toBeTruthy();

    const completed = await act(order.id, 'complete', {
      report: 'Работы выполнены в полном объёме',
      materials: [{ materialId: 'M-005', quantity: 2 }],
    });
    expect(completed.status).toBe('completed');
    expect(completed.completionReport).toContain('полном объёме');

    const stockAfter = db.materials.find((material) => material.id === 'M-005')!.quantity;
    expect(stockAfter).toBe(stockBefore - 2);

    const closed = await act(order.id, 'close');
    expect(closed.status).toBe('closed');

    const detail = await mockDispatch<WorkOrderDetailPayload>('GET', `/work-orders/${order.id}`, {}, undefined);
    expect(detail.success).toBe(true);
    expect(detail.data!.timeline.map((event) => event.status)).toEqual([
      'created',
      'assigned',
      'in_progress',
      'completed',
      'closed',
    ]);
    expect(detail.data!.materials).toHaveLength(1);
    expect(detail.data!.materials[0]).toMatchObject({ materialId: 'M-005', quantity: 2 });
  });

  it('списание больше остатка отклоняется, остаток не меняется', async () => {
    const order = await createOrder('EQ-003');
    await act(order.id, 'assign', { brigadeId: 'BR-1' });
    await act(order.id, 'start');

    const stockBefore = db.materials.find((material) => material.id === 'M-005')!.quantity;
    const response = await mockDispatch<WorkOrder>('POST', `/work-orders/${order.id}/complete`, {}, {
      report: 'Попытка списать больше, чем есть',
      materials: [{ materialId: 'M-005', quantity: stockBefore + 1 }],
    });

    expect(response.success).toBe(false);
    expect(['CONFLICT', 'VALIDATION_ERROR']).toContain(response.error_code);
    expect(response.message).toContain('Недостаточно материала');

    const current = db.workOrders.find((item) => item.id === order.id)!;
    expect(current.status).toBe('in_progress');
    expect(db.materials.find((material) => material.id === 'M-005')!.quantity).toBe(stockBefore);
    expect(db.writeOffs.some((writeOff) => writeOff.workOrderId === order.id)).toBe(false);
  });

  it('дубликаты строк материалов не позволяют превысить остаток суммарно', async () => {
    const order = await createOrder('EQ-003');
    await act(order.id, 'assign', { brigadeId: 'BR-1' });
    await act(order.id, 'start');

    const stockBefore = db.materials.find((material) => material.id === 'M-005')!.quantity;
    const part = Math.floor(stockBefore / 2) + 1;
    const response = await mockDispatch('POST', `/work-orders/${order.id}/complete`, {}, {
      report: 'Попытка списать дублирующими строками',
      materials: [
        { materialId: 'M-005', quantity: part },
        { materialId: 'M-005', quantity: part },
      ],
    });

    expect(response.success).toBe(false);
    expect(response.error_code).toBe('CONFLICT');
    expect(response.message).toContain('Недостаточно материала');
    expect(db.materials.find((material) => material.id === 'M-005')!.quantity).toBe(stockBefore);
    expect(db.workOrders.find((item) => item.id === order.id)!.status).toBe('in_progress');
    expect(db.writeOffs.some((writeOff) => writeOff.workOrderId === order.id)).toBe(false);
  });

  it('сортировка заявок детерминирована при равных ключах', async () => {
    const response = await mockDispatch<Paginated<WorkOrder>>('GET', '/work-orders', {
      sort: 'priority_desc',
      pageSize: '200',
    }, undefined);
    expect(response.success, response.message).toBe(true);
    const items = response.data!.items;
    for (let index = 1; index < items.length; index += 1) {
      if (items[index - 1].priority !== items[index].priority) continue;
      expect(items[index - 1].number.localeCompare(items[index].number)).toBeLessThanOrEqual(0);
    }
  });

  it('дробные page/pageSize нормализуются к минимуму 1', async () => {
    const response = await mockDispatch<Paginated<WorkOrder>>('GET', '/work-orders', {
      page: '0.5',
      pageSize: '0.5',
    }, undefined);

    expect(response.success, response.message).toBe(true);
    expect(response.data!.page).toBe(1);
    expect(response.data!.pageSize).toBe(1);
    expect(response.data!.items).toHaveLength(1);
  });

  it('дата ввода в эксплуатацию проверяется по календарю', async () => {
    const response = await mockDispatch('POST', '/equipment', {}, {
      name: 'Тестовый станок',
      model: 'T-1',
      workshopId: 'WS-1',
      commissioningDate: '2027-02-30',
    });

    expect(response.success).toBe(false);
    expect(response.error_code).toBe('VALIDATION_ERROR');
    expect(db.equipment.some((item) => item.name === 'Тестовый станок')).toBe(false);
  });

  it('нельзя очистить дату ввода в эксплуатацию при обновлении', async () => {
    const response = await mockDispatch('PUT', '/equipment/EQ-001', {}, { commissioningDate: '' });

    expect(response.success).toBe(false);
    expect(response.error_code).toBe('VALIDATION_ERROR');
    expect(db.equipment.find((item) => item.id === 'EQ-001')!.commissioningDate).toBe('2018-03-15');
  });

  it('недопустимый переход created → closed отклоняется', async () => {
    const order = await createOrder('EQ-003');
    const response = await mockDispatch<WorkOrder>('POST', `/work-orders/${order.id}/close`, {}, {});

    expect(response.success).toBe(false);
    expect(response.error_code).toBe('CONFLICT');
    expect(response.message).toContain('Недопустимый переход');
    expect(db.workOrders.find((item) => item.id === order.id)!.status).toBe('created');
  });

  it('отмена после начала работ разрешена правилами переходов', async () => {
    const order = await createOrder('EQ-003');
    await act(order.id, 'assign', { brigadeId: 'BR-1' });
    await act(order.id, 'start');

    const canceled = await act(order.id, 'cancel', { reason: 'Отменено в тесте' });
    expect(canceled.status).toBe('canceled');
  });

  it('create-request из записи графика создаёт плановую заявку с scheduleEntryId', async () => {
    const schedule = await mockDispatch<MaintenanceScheduleEntry>('POST', '/maintenance-schedule', {}, {
      equipmentId: 'EQ-010',
      maintenanceTypeId: 'TO-2',
      plannedDate: '2027-04-01',
      brigadeId: 'BR-1',
    });
    expect(schedule.success, schedule.message).toBe(true);
    const entryId = schedule.data!.id;

    const response = await mockDispatch<WorkOrder>(
      'POST',
      `/maintenance-schedule/${entryId}/create-request`,
      {},
      {},
    );
    expect(response.success, response.message).toBe(true);
    expect(response.data!.scheduleEntryId).toBe(entryId);
    expect(response.data!.type).toBe('planned');
    expect(response.data!.status).toBe('assigned');
    expect(response.data!.brigadeId).toBe('BR-1');
    expect(response.data!.reason).toContain(entryId);
  });

  it('удаление оборудования с активной заявкой → CONFLICT', async () => {
    await createOrder('EQ-001');
    const response = await mockDispatch('DELETE', '/equipment/EQ-001', {}, undefined);

    expect(response.success).toBe(false);
    expect(response.error_code).toBe('CONFLICT');
    expect(db.equipment.some((item) => item.id === 'EQ-001')).toBe(true);
  });

  it('удаление заявки в статусе created → успех', async () => {
    const order = await createOrder('EQ-002');
    const deleted = await mockDispatch('DELETE', `/work-orders/${order.id}`, {}, undefined);
    expect(deleted.success, deleted.message).toBe(true);

    const lookup = await mockDispatch('GET', `/work-orders/${order.id}`, {}, undefined);
    expect(lookup.success).toBe(false);
    expect(lookup.error_code).toBe('NOT_FOUND');
  });

  it('деактивация вида ТО с активными записями графика → CONFLICT', async () => {
    const schedule = await mockDispatch<MaintenanceScheduleEntry>('POST', '/maintenance-schedule', {}, {
      equipmentId: 'EQ-004',
      maintenanceTypeId: 'TO-1',
      plannedDate: '2027-04-02',
    });
    expect(schedule.success, schedule.message).toBe(true);

    const response = await mockDispatch('DELETE', '/maintenance-types/TO-1', {}, undefined);
    expect(response.success).toBe(false);
    expect(response.error_code).toBe('CONFLICT');
    expect(db.maintenanceTypes.find((type) => type.id === 'TO-1')!.isActive).toBe(true);
  });

  it('экспорт: ссылка работает до истечения 15 секунд и истекает после', async () => {
    const created = await mockDispatch<ExportLink>('POST', '/export/report', {}, {
      type: 'requests',
      format: 'pdf',
      from: dayOffset(-40),
      to: TODAY_DAY,
    });
    expect(created.success, created.message).toBe(true);
    const link = created.data!;
    expect(link.url).toMatch(/^\/export\/file\/exp-/);
    expect(new Date(link.expiresAt).getTime()).toBeGreaterThan(Date.now());

    const file = await mockDispatch<ExportFilePayload>('GET', link.url, {}, undefined);
    expect(file.success, file.message).toBe(true);
    expect(file.data!.filename).toMatch(/^requests_.*\.pdf$/);
    expect(file.data!.mimeType).toBe('application/pdf');
    expect(file.data!.encoding).toBe('base64');
    const pdf = atob(file.data!.content);
    expect(pdf.startsWith('%PDF-')).toBe(true);
    expect(file.data!.size).toBe(pdf.length);

    const base = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(base + 16_000);
    const expired = await mockDispatch('GET', link.url, {}, undefined);
    vi.restoreAllMocks();

    expect(expired.success).toBe(false);
    expect(expired.error_code).toBe('NOT_FOUND');
    expect(expired.message).toContain('истекла');
  });

  it('экспорт XLSX: файл является ZIP-архивом с листом отчёта', async () => {
    const created = await mockDispatch<ExportLink>('POST', '/export/report', {}, {
      type: 'requests',
      format: 'xlsx',
      from: dayOffset(-40),
      to: TODAY_DAY,
    });
    expect(created.success, created.message).toBe(true);

    const file = await mockDispatch<ExportFilePayload>('GET', created.data!.url, {}, undefined);
    expect(file.success, file.message).toBe(true);
    expect(file.data!.filename).toMatch(/^requests_.*\.xlsx$/);
    expect(file.data!.mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(file.data!.encoding).toBe('base64');

    const binary = atob(file.data!.content);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    expect(String.fromCharCode(bytes[0], bytes[1])).toBe('PK');
    expect(file.data!.size).toBe(bytes.length);

    const archive = new TextDecoder('utf-8').decode(bytes);
    expect(archive).toContain('xl/worksheets/sheet1.xml');
    expect(archive).toContain('Реестр заявок');
  });

  it('дашборд: KPI > 0, сумма статусов равна количеству оборудования', async () => {
    const response = await mockDispatch<DashboardPayload>('GET', '/dashboard', {}, undefined);
    expect(response.success, response.message).toBe(true);
    const data = response.data!;

    expect(data.kpis.equipmentTotal).toBeGreaterThan(0);
    expect(data.kpis.activeWorkOrders).toBeGreaterThan(0);
    expect(data.equipmentStatus.reduce((sum, slice) => sum + slice.count, 0)).toBe(
      data.kpis.equipmentTotal,
    );
    expect(data.recentWorkOrders).toHaveLength(Math.min(10, db.workOrders.length));
  });

  it('экспорт материалов учитывает цех заявки', async () => {
    const created = await mockDispatch<ExportLink>('POST', '/export/report', {}, {
      type: 'materials',
      format: 'csv',
      from: dayOffset(-60),
      to: TODAY_DAY,
      workshopId: 'WS-1',
    });
    expect(created.success, created.message).toBe(true);

    const file = await mockDispatch<ExportFilePayload>('GET', created.data!.url, {}, undefined);
    expect(file.success, file.message).toBe(true);
    const numbers = new Set(
      file.data!.content
        .split(/\r?\n/)
        .filter((line) => line && !line.startsWith('\uFEFF'))
        .slice(1)
        .filter(Boolean)
        .map((row) => row.split(';').at(-1)!.replace(/"/g, '')),
    );
    const ws1 = new Set(db.workOrders.filter((wo) => wo.workshopId === 'WS-1').map((wo) => wo.number));
    const foreign = db.workOrders.filter((wo) => wo.workshopId !== 'WS-1').map((wo) => wo.number);

    expect(numbers.size).toBeGreaterThan(0);
    for (const number of numbers) expect(ws1.has(number), number).toBe(true);
    expect(foreign.some((number) => numbers.has(number))).toBe(false);
  });

  it('аналитика простоев: top отсортирован по часам убыванию', async () => {
    const response = await mockDispatch<DowntimePayload>('GET', '/analytics/downtime', {
      from: dayOffset(-40),
      to: TODAY_DAY,
    }, undefined);
    expect(response.success, response.message).toBe(true);
    const top = response.data!.top;

    expect(top.length).toBeGreaterThan(0);
    for (let index = 1; index < top.length; index += 1) {
      expect(top[index - 1].hours).toBeGreaterThanOrEqual(top[index].hours);
    }
  });
});
