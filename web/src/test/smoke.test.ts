import { beforeAll, describe, expect, it } from 'vitest';
import { mockDispatch } from '../api/mock';
import { MOCK_NOW } from '../api/mock/seed';
import { setTokens } from '../api/token';
import type { DashboardPayload, Paginated, Equipment, User } from '../types';

const YEAR = MOCK_NOW.getFullYear();

const login = async (email: string) => {
  const res = await mockDispatch<{ accessToken: string; user: User }>('POST', '/auth/login', {}, { email, password: 'toir2027' });
  expect(res.success).toBe(true);
  setTokens(res.data!.accessToken);
  return res.data!.user;
};

describe('smoke: mock API', () => {
  beforeAll(async () => {
    await login('admin@toir-prof.ru');
  });

  it('dashboard', async () => {
    const res = await mockDispatch<DashboardPayload>('GET', '/dashboard', {}, undefined);
    expect(res.success).toBe(true);
    const d = res.data!;
    expect(d.kpis.equipmentTotal).toBe(15);
    expect(d.equipmentStatus.reduce((s, x) => s + x.count, 0)).toBe(15);
    expect(d.recentWorkOrders.length).toBeGreaterThan(0);
    expect(d.dynamics30d.length).toBeGreaterThan(20);
    expect(d.violations.length).toBeGreaterThan(0);
  });

  it('equipment list + detail', async () => {
    const list = await mockDispatch<Paginated<Equipment>>('GET', '/equipment', { page: '1', pageSize: '25' }, undefined);
    expect(list.data!.total).toBe(15);
    const one = await mockDispatch<any>('GET', '/equipment/EQ-001', {}, undefined);
    expect(one.data.equipment.id).toBe('EQ-001');
    expect(Array.isArray(one.data.workOrders)).toBe(true);
  });

  it('work orders lifecycle', async () => {
    const created = await mockDispatch<any>('POST', '/work-orders', {}, {
      equipmentId: 'EQ-003', type: 'current', priority: 'medium',
      description: 'Тестовая заявка: проверка жизненного цикла веб-клиента',
    });
    expect(created.success).toBe(true);
    const wo = created.data;
    expect(wo.number).toMatch(new RegExp('^Z-' + YEAR + '-\\d{4}$'));
    const assigned = await mockDispatch<any>('POST', '/work-orders/' + wo.id + '/assign', {}, { brigadeId: 'BR-1' });
    expect(assigned.data.status).toBe('assigned');
    const started = await mockDispatch<any>('POST', '/work-orders/' + wo.id + '/start', {}, {});
    expect(started.data.status).toBe('in_progress');
    const done = await mockDispatch<any>('POST', '/work-orders/' + wo.id + '/complete', {}, {
      report: 'Работы выполнены в полном объёме',
      materials: [{ materialId: 'M-005', quantity: 2 }],
    });
    expect(done.data.status).toBe('completed');
    const closed = await mockDispatch<any>('POST', '/work-orders/' + wo.id + '/close', {}, {});
    expect(closed.data.status).toBe('closed');
  });

  it('analytics endpoints', async () => {
    const paths: [string, Record<string, string>][] = [
      ['/analytics/requests-by-status', {}],
      ['/analytics/requests-slices', { group: 'type' }],
      ['/analytics/requests-slices', { group: 'priority' }],
      ['/analytics/downtime', {}],
      ['/analytics/materials', {}],
      ['/analytics/schedule-completion', {}],
      ['/analytics/brigades', {}],
      ['/maintenance-schedule', {}],
      ['/maintenance-schedule/upcoming', { days: '7' }],
      ['/maintenance-types', {}],
      ['/materials', {}],
      ['/brigades', {}],
      ['/users', {}],
      ['/notifications', {}],
      ['/search', { q: 'EQ-001' }],
    ];
    for (const [p, q] of paths) {
      const res = await mockDispatch(p === '/analytics/requests-slices' ? 'GET' : 'GET', p, q, undefined);
      expect(res.success, p + ' -> ' + res.message).toBe(true);
    }
  });
});
