import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ApiError } from '../api/client';
import type { QueryParams } from '../api/client';
import { describeApiError } from '../api/errors';
import { getServerRevision, subscribeServerRevision } from '../api/serverEvents';
import type { ApiResponse, Paginated } from '../types';
import { fetchQuery, getCachedQuery } from './queryCache';

export interface QueryState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorCode?: string;
  message: string | null;
  refresh: () => void;
}

/**
 * Загрузка данных по GET-запросу с состояниями loading/error.
 * path === null — запрос не выполняется (страница ещё не готова).
 * refreshMs — период автообновления (polling), как в требованиях (60 с для дашборда).
 *
 * Уже загруженный ответ отдаётся из общего кэша сразу и обновляется в фоне.
 * Благодаря этому повторный вход в раздел не показывает скелетоны.
 */
export function useApiQuery<T>(
  path: string | null,
  opts: { query?: QueryParams; refreshMs?: number } = {},
): QueryState<T> {
  const queryKeyValue = JSON.stringify(opts.query ?? {});
  const serverRevision = useSyncExternalStore(
    subscribeServerRevision,
    getServerRevision,
    getServerRevision,
  );
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<{
    data: T | null;
    loading: boolean;
    error: string | null;
    errorCode?: string;
    message: string | null;
  }>(() => {
    if (!path) return { data: null, loading: false, error: null, message: null };
    const cached = getCachedQuery<T>(path, opts.query);
    return {
      data: cached?.data ?? null,
      loading: !cached,
      error: null,
      message: cached?.message ?? null,
    };
  });

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const refresh = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    if (!path) {
      setState({ data: null, loading: false, error: null, message: null });
      return;
    }

    let cancelled = false;
    const cached = getCachedQuery<T>(path, opts.query);
    setState((current) => ({
      data: cached ? cached.data : current.data,
      loading: !cached || tick > 0,
      error: null,
      errorCode: undefined,
      message: cached ? cached.message : current.message,
    }));

    fetchQuery<T>(path, opts.query)
      .then((response: ApiResponse<T>) => {
        if (cancelled || !aliveRef.current) return;
        if (response.success) {
          setState({
            data: response.data,
            loading: false,
            error: null,
            message: response.message,
          });
        } else {
          setState((current) =>
            current.data
              ? { ...current, loading: false, message: response.message }
              : {
                  data: null,
                  loading: false,
                  error: response.message,
                  errorCode: response.error_code,
                  message: response.message,
                },
          );
        }
      })
      .catch((error: unknown) => {
        if (cancelled || !aliveRef.current) return;
        const message = describeApiError(error, 'Неизвестная ошибка. Попробуйте позже.');
        setState((current) =>
          current.data
            ? { ...current, loading: false, message }
            : { data: null, loading: false, error: message, message },
        );
      });

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, queryKeyValue, tick, serverRevision]);

  // Автообновление (polling)
  useEffect(() => {
    if (!opts.refreshMs || !path) return;
    const id = window.setInterval(refresh, opts.refreshMs);
    return () => window.clearInterval(id);
  }, [opts.refreshMs, path, refresh]);

  return { ...state, refresh };
}

/**
 * Загрузка списка с серверной пагинацией: собирает до maxPages страниц
 * (по умолчанию 5 × 200 = 1000 записей). Нужна там, где фильтр/календарь
 * должен видеть больше одной страницы, а реальный API ограничивает pageSize 200.
 */
export function useApiPagedQuery<T>(
  path: string | null,
  opts: {
    query?: QueryParams;
    pageSize?: number;
    maxPages?: number;
    refreshMs?: number;
  } = {},
): QueryState<Paginated<T>> {
  const pageSize = Math.max(1, Math.min(200, opts.pageSize ?? 200));
  const maxPages = Math.max(1, opts.maxPages ?? 5);
  const queryKeyValue = JSON.stringify(opts.query ?? {});
  const serverRevision = useSyncExternalStore(
    subscribeServerRevision,
    getServerRevision,
    getServerRevision,
  );
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<{
    data: Paginated<T> | null;
    loading: boolean;
    error: string | null;
    errorCode?: string;
    message: string | null;
  }>(() => {
    if (!path) return { data: null, loading: false, error: null, message: null };
    const cached = getCachedQuery<Paginated<T>>(path, {
      ...opts.query,
      page: 1,
      pageSize,
    });
    // Кэш первой страницы используем, только если она содержит весь список.
    const complete = cached && cached.data.total <= cached.data.items.length ? cached.data : null;
    return {
      data: complete,
      loading: !complete,
      error: null,
      message: cached?.message ?? null,
    };
  });

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const refresh = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    if (!path) {
      setState({ data: null, loading: false, error: null, message: null });
      return;
    }

    let cancelled = false;
    setState((current) => ({
      ...current,
      loading: !current.data || tick > 0,
      error: null,
      errorCode: undefined,
    }));

    const load = async () => {
      const first = await fetchQuery<Paginated<T>>(path, {
        ...opts.query,
        page: 1,
        pageSize,
      });
      if (!first.success || !first.data) {
        throw new ApiError(
          first.message || 'Не удалось загрузить данные.',
          0,
          first.error_code,
        );
      }

      const items = [...first.data.items];
      const total = first.data.total;
      const pageCount = Math.min(maxPages, Math.max(1, Math.ceil(total / pageSize)));

      if (pageCount > 1) {
        const rest = await Promise.all(
          Array.from({ length: pageCount - 1 }, (_, index) =>
            fetchQuery<Paginated<T>>(path, {
              ...opts.query,
              page: index + 2,
              pageSize,
            }),
          ),
        );
        for (const response of rest) {
          if (!response.success || !response.data) {
            throw new ApiError(
              response.message || 'Не удалось загрузить данные.',
              0,
              response.error_code,
            );
          }
          items.push(...response.data.items);
        }
      }

      if (cancelled || !aliveRef.current) return;
      setState({
        data: {
          items: items.slice(0, maxPages * pageSize),
          total,
          page: 1,
          pageSize,
        },
        loading: false,
        error: null,
        message: first.message,
      });
    };

    load().catch((error: unknown) => {
      if (cancelled || !aliveRef.current) return;
      const message = describeApiError(error, 'Неизвестная ошибка. Попробуйте позже.');
      const errorCode = error instanceof ApiError ? error.code : undefined;
      setState((current) =>
        current.data
          ? { ...current, loading: false, message }
          : { data: null, loading: false, error: message, errorCode, message },
      );
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, queryKeyValue, tick, serverRevision, pageSize, maxPages]);

  useEffect(() => {
    if (!opts.refreshMs || !path) return;
    const id = window.setInterval(refresh, opts.refreshMs);
    return () => window.clearInterval(id);
  }, [opts.refreshMs, path, refresh]);

  return { ...state, refresh };
}
