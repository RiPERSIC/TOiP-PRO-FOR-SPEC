import { beforeEach, describe, expect, it } from 'vitest';
import { http } from './client';
import { mockDispatch } from './mock';
import { db } from './mock/db';
import { signToken } from './mock/jwt';
import { getToken, setTokens } from './token';
import type { Equipment, GlobalSearchResults, Paginated, User } from '../types';
import { loginAs, resetMockDb } from '../test/mockTestUtils';
import { MOCK_NOW } from './mock/seed';

const YEAR = MOCK_NOW.getFullYear();

interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}

describe('api client + mock transport', () => {
  beforeEach(() => {
    resetMockDb();
    localStorage.clear();
  });

  it('login сохраняет токен (setTokens/getToken)', async () => {
    const response = await http.post<LoginResponse>('/auth/login', {
      email: 'admin@toir-prof.ru',
      password: 'toir2027',
    });
    expect(response.success).toBe(true);
    expect(response.data?.user.email).toBe('admin@toir-prof.ru');
    expect(response.data?.accessToken).toBeTruthy();

    const { setTokens } = await import('./token');
    setTokens(response.data!.accessToken, response.data!.refreshToken);
    expect(getToken()).toBe(response.data!.accessToken);
  });

  it('GET /equipment после логина возвращает данные', async () => {
    await loginAs();
    const response = await http.get<Paginated<Equipment>>('/equipment', { page: 1, pageSize: 25 });
    expect(response.success).toBe(true);
    expect(response.data?.total).toBe(15);
    expect(response.data?.items.length).toBeGreaterThan(0);
    expect(response.data?.items[0].inventoryNumber).toMatch(/^EQ-/);
  });

  it('GET /work-orders/:id несуществующей заявки → NOT_FOUND', async () => {
    await loginAs();
    const response = await http.get('/work-orders/Z-2026-9999');
    expect(response.success).toBe(false);
    expect(response.error_code).toBe('NOT_FOUND');
    expect(response.message).toContain('не найдена');
  });

  it('запрос без токена → UNAUTHORIZED', async () => {
    const response = await http.get('/equipment');
    expect(response.success).toBe(false);
    expect(response.error_code).toBe('UNAUTHORIZED');
  });

  it('POST /work-orders без обязательных полей → VALIDATION_ERROR', async () => {
    await loginAs();
    const response = await http.post('/work-orders', {});
    expect(response.success).toBe(false);
    expect(response.error_code).toBe('VALIDATION_ERROR');
    expect(response.message).toContain('equipmentId');
    expect(response.message).toContain('description');
  });

  it('/search?q= находит заявку по номеру и оборудование по инвентарному номеру', async () => {
    await loginAs();
    const byNumber = await http.get<GlobalSearchResults>('/search', { q: 'Z-' + YEAR + '-0012' });
    expect(byNumber.success).toBe(true);
    expect(
      byNumber.data?.workOrders.some((order) => order.number === 'Z-' + YEAR + '-0012'),
    ).toBe(true);

    const byInventory = await http.get<GlobalSearchResults>('/search', { q: 'EQ-003' });
    expect(byInventory.success).toBe(true);
    expect(byInventory.data?.equipment.some((item) => item.id === 'EQ-003')).toBe(true);
  });

  it('refresh принимает только refresh-токен', async () => {
    const login = await http.post<LoginResponse>('/auth/login', {
      email: 'admin@toir-prof.ru',
      password: 'toir2027',
    });
    const accessToken = login.data!.accessToken;
    const refreshToken = login.data!.refreshToken;

    const rejected = await mockDispatch('POST', '/auth/refresh', {}, { refreshToken: accessToken });
    expect(rejected.success).toBe(false);
    expect(rejected.error_code).toBe('UNAUTHORIZED');

    const accepted = await mockDispatch<LoginResponse>('POST', '/auth/refresh', {}, { refreshToken });
    expect(accepted.success, accepted.message).toBe(true);
    expect(accepted.data?.accessToken).toBeTruthy();
    expect(accepted.data?.refreshToken).toBeTruthy();
  });

  it('просроченный access-токен автоматически обновляется по refresh-токену', async () => {
    const admin = db.users.find((user) => user.email === 'admin@toir-prof.ru')!;
    const expired = signToken(admin, -60, 'access');
    setTokens(expired, signToken(admin, 3600, 'refresh'));

    const response = await http.get('/dashboard');
    expect(response.success, response.message).toBe(true);
    expect(getToken()).not.toBe(expired);
  });

  it('mockDispatch без токена тоже возвращает UNAUTHORIZED', async () => {
    const response = await mockDispatch('GET', '/dashboard', {}, undefined);
    expect(response.success).toBe(false);
    expect(response.error_code).toBe('UNAUTHORIZED');
  });
});
