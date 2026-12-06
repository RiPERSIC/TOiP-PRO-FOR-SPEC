import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeResponseOptions {
  status?: number;
  headers?: Record<string, string>;
}

function fakeResponse(body: unknown, options: FakeResponseOptions = {}): Response {
  const status = options.status ?? 200;
  const headers = options.headers ?? {};
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => headers[name] ?? headers[name.toLowerCase()] ?? null,
    },
    json: async () => body,
  } as unknown as Response;
}

function authorizationOf(init?: RequestInit): string | null {
  const headers = (init?.headers ?? {}) as Record<string, string>;
  return headers['Authorization'] ?? headers['authorization'] ?? null;
}

describe('api client · реальный транспорт', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_USE_MOCK', 'false');
    vi.stubEnv('VITE_API_URL', 'http://api.test/api/v1');
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('сохраняет message, error_code и details сервера в ApiError', async () => {
    const details = [{ field: 'email', message: 'Обязательное поле' }];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        fakeResponse(
          {
            success: false,
            data: null,
            message: 'Поле email обязательно',
            error_code: 'VALIDATION_ERROR',
            details,
          },
          { status: 400 },
        ),
      ),
    );

    const { http, ApiError } = await import('./client');
    const caught = await http.post('/auth/login', {}).catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(ApiError);
    const error = caught as InstanceType<typeof ApiError>;
    expect(error.status).toBe(400);
    expect(error.message).toBe('Поле email обязательно');
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.errorCode).toBe('VALIDATION_ERROR');
    expect(error.error_code).toBe('VALIDATION_ERROR');
    expect(error.details).toEqual(details);
  });

  it('дополняет 429 сообщением из Retry-After и сохраняет исходный текст', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        fakeResponse(
          {
            success: false,
            data: null,
            message: 'Слишком много запросов.',
            error_code: 'RATE_LIMITED',
          },
          { status: 429, headers: { 'Retry-After': '7' } },
        ),
      ),
    );

    const { http, ApiError } = await import('./client');
    const caught = await http.post('/auth/login', {}).catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(ApiError);
    const error = caught as InstanceType<typeof ApiError>;
    expect(error.status).toBe(429);
    expect(error.code).toBe('RATE_LIMITED');
    expect(error.retryAfter).toBe(7);
    expect(error.message).toContain('Слишком много запросов.');
    expect(error.message).toContain('Повторите через 7 с.');
  });

  it('обновляет сессию один раз при параллельных 401 и сохраняет ротацию refresh', async () => {
    const refreshBodies: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshBodies.push(String(init?.body ?? ''));
        return fakeResponse({
          success: true,
          data: { accessToken: 'access-2', refreshToken: 'refresh-2' },
          message: 'ok',
        });
      }
      if (authorizationOf(init) === 'Bearer access-2') {
        return fakeResponse({ success: true, data: { url }, message: 'ok' });
      }
      return fakeResponse(
        {
          success: false,
          data: null,
          message: 'Требуется авторизация.',
          error_code: 'UNAUTHORIZED',
        },
        { status: 401 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const token = await import('./token');
    token.setTokens('access-1', 'refresh-1');
    const { http } = await import('./client');

    const [left, right] = await Promise.all([http.get('/equipment'), http.get('/brigades')]);

    expect(left.success, left.message).toBe(true);
    expect(right.success, right.message).toBe(true);
    expect(refreshBodies).toHaveLength(1);
    expect(JSON.parse(refreshBodies[0])).toEqual({ refreshToken: 'refresh-1' });
    expect(token.getToken()).toBe('access-2');
    expect(token.getRefreshToken()).toBe('refresh-2');
  });

  it('при отказе refresh очищает access и refresh токены', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        fakeResponse(
          {
            success: false,
            data: null,
            message: 'Refresh-токен отозван.',
            error_code: 'UNAUTHORIZED',
          },
          { status: 401 },
        ),
      ),
    );

    const token = await import('./token');
    token.setTokens('access-1', 'refresh-1');
    const { http } = await import('./client');

    await expect(http.get('/equipment')).rejects.toThrow('Refresh-токен отозван.');
    expect(token.getToken()).toBeNull();
    expect(token.getRefreshToken()).toBeNull();
  });
});
