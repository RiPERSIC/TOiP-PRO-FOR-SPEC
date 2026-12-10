import type { ApiResponse } from '../types';
import { getRefreshToken, getToken, setTokens } from './token';

export const API_BASE = (import.meta.env.VITE_API_URL ?? 'https://toip-pro-for-spec.onrender.com/api/v1').replace(/\/$/, '');
export const USE_MOCK = import.meta.env.MODE === 'test' && import.meta.env.VITE_USE_MOCK !== 'false';

export class ApiError extends Error {
  status: number;
  /** Код ошибки сервера (`error_code`). */
  code?: string;
  /** Синоним code для кода реального контракта. */
  errorCode?: string;
  /** Точное имя поля серверного контракта. */
  error_code?: string;
  /** Детали валидации/импорта из поля details. */
  details?: unknown;
  /** Секунды из заголовка Retry-After (если сервер их прислал). */
  retryAfter?: number;

  constructor(
    message: string,
    status: number,
    code?: string,
    details?: unknown,
    retryAfter?: number,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.errorCode = code;
    this.error_code = code;
    this.details = details;
    this.retryAfter = retryAfter;
  }
}

export type QueryParams = Record<string, string | number | boolean | undefined | null>;

function buildQueryString(query?: QueryParams): string {
  if (!query) return '';
  const parts: string[] = [];
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

/** Retry-After приходит в секундах либо HTTP-датой. */
export function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, Math.ceil((date - Date.now()) / 1000));
}

function errorMessageWithRetry(message: string, retryAfter?: number): string {
  if (retryAfter === undefined) return message;
  if (/повторите через/i.test(message)) return message;
  return message.replace(/[.\s]+$/, '') + '. Повторите через ' + retryAfter + ' с.';
}

/**
 * Единая точка доступа к REST API.
 * Возвращает ответ в формате { success, data, message, error_code }.
 * При USE_MOCK=true запросы обрабатывает встроенный mock-бэкенд.
 */
const AUTH_PATHS = new Set(['/auth/login', '/auth/refresh', '/auth/logout']);

interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
}

let refreshPromise: Promise<boolean> | null = null;

export async function refreshSession(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const refreshToken = getRefreshToken();
    if (!refreshToken) return false;
    if (USE_MOCK) {
      const { mockDispatch } = await import('./mock');
      const result = await mockDispatch<RefreshResponse>('POST', '/auth/refresh', {}, { refreshToken });
      if (!result.success || !result.data) return false;
      setTokens(result.data.accessToken, result.data.refreshToken);
      return true;
    }
    try {
      const response = await fetch(API_BASE + '/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      const payload = (await response.json().catch(() => null)) as ApiResponse<RefreshResponse> | null;
      if (!response.ok || !payload?.success || !payload.data) {
        // Старый refresh отозван/истёк — локальная сессия больше недействительна.
        if (response.status === 400 || response.status === 401) setTokens(null, null);
        return false;
      }
      // Реальный backend ротирует refresh: сохраняем обе новые пары.
      setTokens(payload.data.accessToken, payload.data.refreshToken);
      return true;
    } catch {
      return false;
    }
  })().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

function canRefresh(path: string): boolean {
  return !AUTH_PATHS.has(path);
}

export async function api<T>(
  method: string,
  path: string,
  opts: { query?: QueryParams; body?: unknown; formData?: FormData } = {},
): Promise<ApiResponse<T>> {
  if (USE_MOCK) {
    // Динамический импорт: mock-бэкенд попадает в отдельный чанк
    const { mockDispatch } = await import('./mock');
    const payload = opts.formData ?? opts.body;
    const result = await mockDispatch<T>(method, path, opts.query ?? {}, payload);
    if (result.success || result.error_code !== 'UNAUTHORIZED' || !canRefresh(path)) return result;
    const refreshed = await refreshSession();
    if (!refreshed) return result;
    return mockDispatch<T>(method, path, opts.query ?? {}, payload);
  }

  const url = API_BASE + path + buildQueryString(opts.query);

  const send = async (): Promise<Response> => {
    // Content-Type только при наличии тела: ASP.NET Core отвергает пустой
    // JSON-body (400 «Некорректный JSON») на GET и bodyless POST/DELETE.
    // Для multipart Content-Type с boundary выставляет сам браузер.
    const headers: Record<string, string> = {};
    const isForm = opts.formData !== undefined;
    if (!isForm && opts.body !== undefined) headers['Content-Type'] = 'application/json';
    const token = getToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;
    return fetch(url, {
      method,
      headers,
      body: isForm
        ? opts.formData
        : opts.body !== undefined
          ? JSON.stringify(opts.body)
          : undefined,
    });
  };

  let response: Response;
  try {
    response = await send();
  } catch {
    throw new ApiError('Ошибка соединения с сервером. Проверьте доступность сети.', 0, 'NETWORK_ERROR');
  }

  let payload = (await response.json().catch(() => null)) as ApiResponse<T> | null;
  if ((response.status === 401 || payload?.error_code === 'UNAUTHORIZED') && canRefresh(path)) {
    const refreshed = await refreshSession();
    if (refreshed) {
      try {
        response = await send();
      } catch {
        throw new ApiError('Ошибка соединения с сервером. Проверьте доступность сети.', 0, 'NETWORK_ERROR');
      }
      payload = (await response.json().catch(() => null)) as ApiResponse<T> | null;
    }
  }
  if (response.status === 429) {
    const retryAfter = parseRetryAfter(response.headers.get('Retry-After'));
    const baseMessage = payload?.message?.trim() || 'Слишком много запросов.';
    throw new ApiError(
      errorMessageWithRetry(baseMessage, retryAfter ?? 60),
      429,
      payload?.error_code ?? 'RATE_LIMITED',
      payload?.details,
      retryAfter,
    );
  }
  if (!payload) {
    throw new ApiError('Некорректный ответ сервера.', response.status, 'BAD_RESPONSE');
  }
  if (!response.ok || !payload.success) {
    throw new ApiError(
      payload.message || 'Ошибка запроса.',
      response.status,
      payload.error_code,
      payload.details,
    );
  }
  return payload;
}

// ---------- Типизированные обёртки ----------

export const http = {
  get: <T>(path: string, query?: QueryParams) => api<T>('GET', path, { query }),
  post: <T>(path: string, body?: unknown, query?: QueryParams) => api<T>('POST', path, { body, query }),
  put: <T>(path: string, body?: unknown) => api<T>('PUT', path, { body }),
  del: <T>(path: string) => api<T>('DELETE', path),
  /** multipart/form-data: импорт CSV/XLSX. */
  upload: <T>(path: string, formData: FormData) => api<T>('POST', path, { formData }),
};
