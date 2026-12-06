import { api } from '../api/client';
import type { QueryParams } from '../api/client';
import { getToken } from '../api/token';
import type { ApiResponse } from '../types';

/**
 * Небольшой слой кэширования GET-запросов.
 *
 * Зачем: mock-бэкенд отвечает с искусственной задержкой, поэтому при каждом
 * переходе между разделами пользователь видел скелетоны. Кэш отдаёт уже
 * загруженные данные сразу, а свежесть поддерживается фоновым перезапросом
 * (stale-while-revalidate). Одновременные запросы одного и того же ресурса
 * объединяются в один промис.
 */
export interface CachedQuery<T> {
  data: T;
  message: string | null;
  updatedAt: number;
}

const CACHE_TTL = 15 * 60_000;
const cache = new Map<string, CachedQuery<unknown>>();
const inflight = new Map<string, Promise<ApiResponse<unknown>>>();
let cacheOwner: string | null = null;

function ensureOwner(): void {
  const token = getToken();
  if (token === cacheOwner) return;
  // Смена пользователя не должна показывать чужие данные.
  cacheOwner = token;
  cache.clear();
  inflight.clear();
}

/** Стабильный ключ запроса: порядок полей не влияет на результат. */
export function queryKey(path: string, query?: QueryParams): string {
  const entries = Object.entries(query ?? {})
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .sort(([left], [right]) => left.localeCompare(right));
  const suffix = entries.map(([key, value]) => `${key}=${String(value)}`).join('&');
  return suffix ? `${path}?${suffix}` : path;
}

export function getCachedQuery<T>(path: string, query?: QueryParams): CachedQuery<T> | null {
  ensureOwner();
  const entry = cache.get(queryKey(path, query));
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > CACHE_TTL) {
    cache.delete(queryKey(path, query));
    return null;
  }
  return entry as CachedQuery<T>;
}

/** GET с дедупликацией одновременных запросов и записью успешного ответа в кэш. */
export function fetchQuery<T>(path: string, query?: QueryParams): Promise<ApiResponse<T>> {
  ensureOwner();
  const key = queryKey(path, query);
  const pending = inflight.get(key);
  if (pending) return pending as Promise<ApiResponse<T>>;

  const promise = api<T>('GET', path, { query })
    .then((response) => {
      if (response.success) {
        cache.set(key, {
          data: response.data,
          message: response.message,
          updatedAt: Date.now(),
        });
      }
      return response;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, promise as Promise<ApiResponse<unknown>>);
  return promise;
}

/**
 * Предзагрузка по намерению: вызывается при наведении/фокусе на пункт меню.
 * Ошибки намеренно глушим — это необязательная оптимизация.
 */
export function prefetchQuery<T>(path: string, query?: QueryParams): void {
  ensureOwner();
  const key = queryKey(path, query);
  if (inflight.has(key)) return;

  const cached = cache.get(key);
  if (cached && Date.now() - cached.updatedAt < 20_000) return;

  void fetchQuery<T>(path, query).catch(() => undefined);
}

/** Сброс кэша после массовых изменений (например, при выходе из системы). */
export function invalidateQueryCache(pathPrefix?: string): void {
  ensureOwner();
  if (!pathPrefix) {
    cache.clear();
    return;
  }
  for (const key of cache.keys()) {
    if (key.startsWith(pathPrefix)) cache.delete(key);
  }
}
