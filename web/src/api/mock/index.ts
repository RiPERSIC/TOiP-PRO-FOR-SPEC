import type { ApiResponse, User } from '../../types';
import { getToken } from '../token';
import { db } from './db';
import { route } from './handlers';
import { verifyToken } from './jwt';

export type QueryValue = string | number | boolean | undefined | null;
export type MockQuery = Record<string, QueryValue>;

const PUBLIC_PATHS: Array<{ method: string; pattern: RegExp }> = [
  { method: 'POST', pattern: /^\/auth\/login$/ },
  { method: 'POST', pattern: /^\/auth\/refresh$/ },
  { method: 'POST', pattern: /^\/auth\/logout$/ },
  { method: 'GET', pattern: /^\/export\/file\/[^/]+$/ },
];

function normalizePath(path: string): string {
  const withoutQuery = path.split('?')[0] || '/';
  const trimmed = withoutQuery.replace(/\/+$/, '');
  return trimmed || '/';
}

function normalizeQuery(query: MockQuery | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!query) return result;
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    result[key] = String(value);
  }
  return result;
}

function asBody(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  return {};
}

function readToken(): string | null {
  try {
    return getToken();
  } catch {
    return null;
  }
}

function fail(code: string, message: string): ApiResponse<null> {
  return { success: false, data: null, message, error_code: code };
}

function latency(): Promise<void> {
  const ms = 150 + Math.floor(Math.random() * 251);
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Единая точка входа mock-бэкенда.
 * Формат ответа совпадает с реальным API: { success, data, message, error_code? }.
 */
export async function mockDispatch<T>(
  method: string,
  path: string,
  query: MockQuery | undefined,
  body: unknown,
): Promise<ApiResponse<T>> {
  await latency();
  try {
    const normalizedMethod = method.toUpperCase();
    const normalizedPath = normalizePath(path);
    const normalizedQuery = normalizeQuery(query);
    const isPublic = PUBLIC_PATHS.some(
      (item) => item.method === normalizedMethod && item.pattern.test(normalizedPath),
    );
    const rawToken = readToken() ?? undefined;
    let user: User | null = null;

    if (!isPublic) {
      const payload = rawToken ? verifyToken(rawToken) : null;
      if (!payload || payload.typ !== 'access') {
        return fail('UNAUTHORIZED', 'Требуется авторизация. Войдите в систему.') as ApiResponse<T>;
      }
      user = db.users.find((candidate) => candidate.id === payload.sub) ?? null;
      if (!user || !user.isActive) {
        return fail('UNAUTHORIZED', 'Сессия недействительна. Войдите в систему заново.') as ApiResponse<T>;
      }
    }

    const result = await route({
      method: normalizedMethod,
      path: normalizedPath,
      query: normalizedQuery,
      body: asBody(body),
      user,
      rawToken,
    });
    return result as ApiResponse<T>;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return fail('INTERNAL_ERROR', 'Внутренняя ошибка mock-сервера: ' + message) as ApiResponse<T>;
  }
}
