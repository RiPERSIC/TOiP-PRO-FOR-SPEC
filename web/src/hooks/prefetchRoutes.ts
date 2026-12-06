import { defaultFilters, filtersToQuery } from '../pages/analytics/components/types';
import { MOCK_TODAY, monthRange } from '../pages/schedule/components/date';
import { prefetchQuery } from './queryCache';

/**
 * Предзагрузка данных при наведении на пункт меню.
 *
 * Запросы стартуют чуть раньше клика, а useApiQuery затем присоединяется
 * к тому же промису — страница открывается без ожидания mock-задержки.
 */
const analyticsQuery = filtersToQuery(defaultFilters());
const scheduleMonth = monthRange(MOCK_TODAY);

const PREFETCH_ROUTES: Record<string, () => void> = {
  '/': () => {
    prefetchQuery('/dashboard');
    prefetchQuery('/equipment', { pageSize: 100 });
    prefetchQuery('/brigades');
  },
  '/analytics': () => {
    prefetchQuery('/equipment', { pageSize: 200 });
    prefetchQuery('/maintenance-types');
    prefetchQuery('/brigades');
    prefetchQuery('/analytics/requests-by-status', analyticsQuery);
    prefetchQuery('/analytics/requests-slices', { ...analyticsQuery, group: 'type' });
    prefetchQuery('/analytics/requests-slices', { ...analyticsQuery, group: 'priority' });
    prefetchQuery('/analytics/downtime', analyticsQuery);
    prefetchQuery('/analytics/materials', analyticsQuery);
    prefetchQuery('/analytics/schedule-completion', analyticsQuery);
    prefetchQuery('/analytics/schedule-completion', {
      from: scheduleMonth.from,
      to: scheduleMonth.to,
    });
    prefetchQuery('/analytics/brigades', analyticsQuery);
  },
  '/work-orders': () => {
    prefetchQuery('/work-orders', {
      sort: 'createdAt',
      order: 'desc',
      page: 1,
      pageSize: 25,
    });
    prefetchQuery('/brigades');
  },
  '/equipment': () => {
    prefetchQuery('/equipment/status-summary');
    prefetchQuery('/equipment', { page: 1, pageSize: 200 });
  },
  '/schedule': () => {
    prefetchQuery('/maintenance-types');
    prefetchQuery('/equipment', { page: 1, pageSize: 200 });
    prefetchQuery('/brigades');
    prefetchQuery('/maintenance-schedule', { page: 1, pageSize: 200 });
    prefetchQuery('/maintenance-schedule', {
      from: scheduleMonth.from,
      to: scheduleMonth.to,
      page: 1,
      pageSize: 200,
    });
  },
  '/references': () => {
    prefetchQuery('/maintenance-types');
  },
  '/users': () => {
    prefetchQuery('/users');
    prefetchQuery('/brigades');
  },
};

export function prefetchRoute(path: string): void {
  PREFETCH_ROUTES[path]?.();
}
