import { mockDispatch } from '../api/mock';
import { db } from '../api/mock/db';
import { SEED } from '../api/mock/seed';
import { setTokens } from '../api/token';
import type { User } from '../types';

/**
 * Возвращает mock-БД к исходному состоянию (Приложение 6).
 * Синглтон `db` нельзя пересоздать, поэтому заменяем все его коллекции клонами SEED.
 */
export function resetMockDb(): void {
  const fresh = JSON.parse(JSON.stringify(SEED)) as typeof SEED;
  const target = db as unknown as Record<string, unknown>;
  for (const key of Object.keys(fresh)) {
    target[key] = (fresh as unknown as Record<string, unknown>)[key];
  }
}

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: User;
}

/** Логин через публичный mock-API; сохраняет токен в localStorage. */
export async function loginAs(
  email = 'admin@toir-prof.ru',
  password = 'toir2027',
): Promise<User> {
  const response = await mockDispatch<LoginResult>('POST', '/auth/login', {}, { email, password });
  if (!response.success || !response.data) {
    throw new Error(response.message || 'Не удалось войти в mock-API.');
  }
  setTokens(response.data.accessToken, response.data.refreshToken);
  return response.data.user;
}
