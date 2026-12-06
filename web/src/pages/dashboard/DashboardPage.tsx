import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { IconRefresh } from '../../components/ui/icons';
import { useApiQuery } from '../../hooks/useApiQuery';
import type { DashboardPayload, Equipment, EquipmentStatus, Paginated } from '../../types';
import { formatDate } from '../../utils/format';
import { KpiGrid } from './components/KpiGrid';
import { StatusDonutCard } from './components/StatusDonutCard';
import { WorkshopBarCard } from './components/WorkshopBarCard';
import { DynamicsLineCard } from './components/DynamicsLineCard';
import { DowntimeTopCard } from './components/DowntimeTopCard';
import { RecentOrdersCard } from './components/RecentOrdersCard';
import { ViolationsCard } from './components/ViolationsCard';
import { EquipmentStatusModal } from './components/EquipmentStatusModal';
import type { BrigadeListItem } from './components/constants';
import './dashboard.css';

function formatLongDate(value: string | undefined): string {
  if (!value) return '';
  const parts = value.split('-').map(Number);
  if (parts.length !== 3 || parts.some((part) => Number.isNaN(part))) return formatDate(value);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function KpiSkeleton() {
  return (
    <div className="dash-skeleton-card">
      <div className="dash-skeleton-card__head">
        <Skeleton w="52%" h={14} />
        <Skeleton w={30} h={30} radius="var(--radius-sm)" />
      </div>
      <Skeleton w="64%" h={28} />
      <Skeleton w="44%" h={12} />
    </div>
  );
}

function ChartSkeleton({ height = 270 }: { height?: number }) {
  return (
    <div className="dash-skeleton-card">
      <Skeleton w="42%" h={18} />
      <Skeleton w="64%" h={12} />
      <Skeleton h={height} />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="dash-stack" aria-busy="true">
      <div className="dash-kpis">
        {Array.from({ length: 6 }).map((_, index) => (
          <KpiSkeleton key={index} />
        ))}
      </div>
      <div className="dash-grid-2">
        <ChartSkeleton />
        <ChartSkeleton />
      </div>
      <div className="dash-grid-2 dash-grid-wide">
        <ChartSkeleton />
        <ChartSkeleton />
      </div>
      <div className="dash-skeleton-card">
        <Skeleton w="30%" h={18} />
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} h={16} />
        ))}
      </div>
    </div>
  );
}

/** Главный дашборд руководителя. */
export default function DashboardPage() {
  const navigate = useNavigate();
  const [statusModal, setStatusModal] = useState<EquipmentStatus | null>(null);

  const { data, loading, error, refresh } = useApiQuery<DashboardPayload>('/dashboard', {
    refreshMs: 60000,
  });

  const equipmentQuery = useApiQuery<Paginated<Equipment>>('/equipment', {
    query: { pageSize: 100 },
  });
  const brigadesQuery = useApiQuery<BrigadeListItem[]>('/brigades');

  const equipmentMap = useMemo(() => {
    const map = new Map<string, Equipment>();
    for (const item of equipmentQuery.data?.items ?? []) map.set(item.id, item);
    return map;
  }, [equipmentQuery.data]);

  const brigadeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const brigade of brigadesQuery.data ?? []) map.set(brigade.id, brigade.code);
    return map;
  }, [brigadesQuery.data]);

  const lastDay = data?.dynamics30d[data.dynamics30d.length - 1]?.date;
  const dateLabel = formatLongDate(lastDay);

  return (
    <div className="page page-dashboard">
      <div className="page-head">
        <div className="page-title">
          <h1>Дашборд руководителя</h1>
          <span className="subtitle">
            {dateLabel ? 'Сводка на ' + dateLabel : 'Оперативная сводка по ТОиР'}
          </span>
        </div>
        <div className="dash-head-actions">
          <Button
            variant="secondary"
            size="sm"
            icon={<IconRefresh size={15} />}
            loading={loading}
            onClick={refresh}
          >
            Обновить
          </Button>
        </div>
      </div>

      {loading && !data ? (
        <DashboardSkeleton />
      ) : error ? (
        <Card>
          <ErrorState message={error} onRetry={refresh} />
        </Card>
      ) : !data ? (
        <Card>
          <EmptyState
            title="Данные недоступны"
            description="Не удалось получить показатели дашборда. Попробуйте обновить страницу."
            action={
              <Button variant="secondary" icon={<IconRefresh size={15} />} onClick={refresh}>
                Обновить
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="dash-stack">
          <KpiGrid kpis={data.kpis} />

          <div className="dash-grid-2">
            <StatusDonutCard slices={data.equipmentStatus} onSliceClick={setStatusModal} />
            <WorkshopBarCard
              rows={data.requestsByWorkshop}
              onWorkshopClick={(workshopId) => navigate('/analytics?workshopId=' + workshopId)}
            />
          </div>

          <div className="dash-grid-2 dash-grid-wide">
            <DynamicsLineCard points={data.dynamics30d} />
            <DowntimeTopCard
              items={data.downtimeTop}
              onEquipmentClick={(equipmentId) => navigate('/equipment/' + equipmentId)}
            />
          </div>

          <RecentOrdersCard
            rows={data.recentWorkOrders}
            equipment={equipmentMap}
            brigades={brigadeMap}
            onRowClick={(row) => navigate('/work-orders/' + row.id)}
          />

          <ViolationsCard violations={data.violations} />
        </div>
      )}

      <EquipmentStatusModal status={statusModal} onClose={() => setStatusModal(null)} />
    </div>
  );
}
