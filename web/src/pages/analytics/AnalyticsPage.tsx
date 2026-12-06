import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, useToast } from '../../components/ui';
import { IconFileText, IconRefresh } from '../../components/ui/icons';
import { useApiQuery } from '../../hooks/useApiQuery';
import type { Brigade, Equipment, MaintenanceType, Paginated } from '../../types';
import { printBlock } from '../../utils/export';
import { FilterPanel } from './components/FilterPanel';
import { RequestsSummary } from './components/RequestsSummary';
import { DowntimeBlock } from './components/DowntimeBlock';
import { MaterialsBlock } from './components/MaterialsBlock';
import { ScheduleBlock } from './components/ScheduleBlock';
import { BrigadesBlock } from './components/BrigadesBlock';
import {
  cloneFilters,
  defaultFilters,
  filtersToQuery,
  formatPeriodLabel,
  initialFilters,
  loadSavedFilters,
  normalizeFilters,
  periodRange,
  persistSavedFilters,
  workshopScopeLabel,
} from './components/types';
import type {
  AnalyticsFilterValues,
  AnalyticsPeriod,
  SavedAnalyticsFilter,
} from './components/types';
import './analytics.css';

/** Экран «Аналитика»: фильтры и пять блоков показателей ТОиР. */
export default function AnalyticsPage() {
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const pageRef = useRef<HTMLDivElement>(null);

  const [draft, setDraft] = useState<AnalyticsFilterValues>(() =>
    initialFilters(searchParams.getAll('workshopId')),
  );
  const [applied, setApplied] = useState<AnalyticsFilterValues>(() =>
    initialFilters(searchParams.getAll('workshopId')),
  );
  const [saved, setSaved] = useState<SavedAnalyticsFilter[]>(loadSavedFilters);
  const [refreshToken, setRefreshToken] = useState(0);

  const query = useMemo(() => filtersToQuery(applied), [applied]);
  const periodLabel = formatPeriodLabel(applied.from, applied.to);

  const equipmentQuery = useApiQuery<Paginated<Equipment>>('/equipment', {
    query: { pageSize: 200 },
  });
  const typesQuery = useApiQuery<MaintenanceType[]>('/maintenance-types');
  const brigadesQuery = useApiQuery<Brigade[]>('/brigades');

  const equipmentMap = useMemo(() => {
    const map = new Map<string, Equipment>();
    for (const item of equipmentQuery.data?.items ?? []) map.set(item.id, item);
    return map;
  }, [equipmentQuery.data]);

  const typesMap = useMemo(() => {
    const map = new Map<string, MaintenanceType>();
    for (const item of typesQuery.data ?? []) map.set(item.id, item);
    return map;
  }, [typesQuery.data]);

  const brigadeMap = useMemo(() => {
    const map = new Map<string, Brigade>();
    for (const item of brigadesQuery.data ?? []) map.set(item.id, item);
    return map;
  }, [brigadesQuery.data]);

  const handleDraftChange = (patch: Partial<AnalyticsFilterValues>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  const handlePeriodChange = (period: AnalyticsPeriod) => {
    const range = periodRange(period);
    setDraft((current) => ({ ...current, period, from: range.from, to: range.to }));
  };

  const handleApply = () => {
    if (!draft.from || !draft.to) {
      toast.error('Укажите начало и окончание периода.');
      return;
    }
    if (draft.from > draft.to) {
      toast.error('Дата начала периода не может быть позже даты окончания.');
      return;
    }
    const next = normalizeFilters(draft);
    setDraft(next);
    setApplied(cloneFilters(next));
    setRefreshToken((token) => token + 1);
    toast.success('Фильтры применены ко всем блокам.');
  };

  const handleReset = () => {
    const next = defaultFilters();
    setDraft(next);
    setApplied(cloneFilters(next));
    setRefreshToken((token) => token + 1);
    toast.info('Фильтры сброшены к значениям по умолчанию.');
  };

  const handleSave = () => {
    if (!draft.from || !draft.to) {
      toast.error('Укажите начало и окончание периода перед сохранением фильтра.');
      return;
    }
    if (draft.from > draft.to) {
      toast.error('Дата начала периода не может быть позже даты окончания.');
      return;
    }
    const normalized = normalizeFilters(draft);
    const fallbackName =
      'Фильтр · ' +
      formatPeriodLabel(normalized.from, normalized.to) +
      (normalized.workshopIds.length > 0
        ? ' · ' + workshopScopeLabel(normalized.workshopIds)
        : '');
    const entered = window.prompt('Название сохранённого фильтра', fallbackName);
    if (!entered || !entered.trim()) return;
    const name = entered.trim();
    const existing = saved.find((item) => item.name.toLowerCase() === name.toLowerCase());
    const nextItem: SavedAnalyticsFilter = {
      id: existing?.id ?? 'flt-' + Date.now(),
      name,
      filters: cloneFilters(normalized),
      createdAt: new Date().toISOString(),
    };
    const next = existing
      ? saved.map((item) => (item.id === existing.id ? nextItem : item))
      : [...saved, nextItem];

    if (!persistSavedFilters(next)) {
      toast.error('Не удалось сохранить фильтр: локальное хранилище недоступно.');
      return;
    }
    setSaved(next);
    toast.success(existing ? 'Сохранённый фильтр обновлён.' : 'Фильтр сохранён.');
  };

  const handleApplySaved = (item: SavedAnalyticsFilter) => {
    const next = cloneFilters(item.filters);
    setDraft(next);
    setApplied(cloneFilters(next));
    setRefreshToken((token) => token + 1);
    toast.info('Применён фильтр «' + item.name + '».');
  };

  const handleDeleteSaved = (id: string) => {
    const next = saved.filter((item) => item.id !== id);
    if (!persistSavedFilters(next)) {
      toast.error('Не удалось обновить сохранённые фильтры.');
      return;
    }
    setSaved(next);
    toast.info('Сохранённый фильтр удалён.');
  };

  const handleRefresh = () => {
    setRefreshToken((token) => token + 1);
  };

  const handleExportPage = () => {
    try {
      printBlock(pageRef.current, 'Аналитика · ' + periodLabel);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось открыть печать страницы.');
    }
  };

  return (
    <div className="page page-analytics" ref={pageRef}>
      <div className="page-head">
        <div className="page-title">
          <h1>Аналитика</h1>
          <span className="subtitle">
            Заявки, простои, материалы и график ТО · {periodLabel} ·{' '}
            {workshopScopeLabel(applied.workshopIds)}
          </span>
        </div>
        <div className="an-head-actions no-print">
          <Button
            variant="secondary"
            size="sm"
            icon={<IconRefresh size={15} />}
            onClick={handleRefresh}
          >
            Обновить
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<IconFileText size={15} />}
            onClick={handleExportPage}
          >
            Экспортировать страницу
          </Button>
        </div>
      </div>

      <FilterPanel
        draft={draft}
        loading={false}
        saved={saved}
        onChange={handleDraftChange}
        onPeriodChange={handlePeriodChange}
        onApply={handleApply}
        onReset={handleReset}
        onSave={handleSave}
        onApplySaved={handleApplySaved}
        onDeleteSaved={handleDeleteSaved}
      />

      <div className="an-stack">
        <RequestsSummary query={query} refreshToken={refreshToken} periodLabel={periodLabel} />
        <DowntimeBlock
          query={query}
          refreshToken={refreshToken}
          periodLabel={periodLabel}
          equipmentMap={equipmentMap}
        />
        <MaterialsBlock query={query} refreshToken={refreshToken} periodLabel={periodLabel} />
        <ScheduleBlock
          query={query}
          refreshToken={refreshToken}
          periodLabel={periodLabel}
          equipmentMap={equipmentMap}
          typesMap={typesMap}
        />
        <BrigadesBlock
          query={query}
          refreshToken={refreshToken}
          periodLabel={periodLabel}
          brigadeMap={brigadeMap}
          equipmentMap={equipmentMap}
        />
      </div>
    </div>
  );
}
