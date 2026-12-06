import { useEffect, useRef } from 'react';
import type { QueryParams } from '../../../api/client';
import { useApiQuery } from '../../../hooks/useApiQuery';
import type { QueryState } from '../../../hooks/useApiQuery';

/**
 * Загрузка данных блока аналитики с принудительным обновлением по кнопке «Применить».
 * Если вместе с refreshToken изменились параметры — запрос уже выполнит useApiQuery,
 * повторный вызов refresh не нужен.
 */
export function useBlockQuery<T>(
  path: string,
  query: QueryParams,
  refreshToken: number,
): QueryState<T> {
  const state = useApiQuery<T>(path, { query });
  const queryKey = JSON.stringify(query);
  const previousKey = useRef(queryKey);
  const previousToken = useRef(refreshToken);
  const refreshRef = useRef(state.refresh);
  refreshRef.current = state.refresh;

  useEffect(() => {
    const keyChanged = previousKey.current !== queryKey;
    previousKey.current = queryKey;
    if (refreshToken === previousToken.current) return;
    previousToken.current = refreshToken;
    if (!keyChanged) refreshRef.current();
  }, [queryKey, refreshToken]);

  return state;
}
