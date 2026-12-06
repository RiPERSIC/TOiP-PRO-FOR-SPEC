import { Skeleton } from '../../../components/ui';

/** Скелетон предпросмотра отчёта на время загрузки данных. */
export function ReportsSkeleton() {
  return (
    <div className="page-reports__skeleton" aria-busy="true" aria-label="Формирование отчёта">
      <div className="page-reports__skeleton-head">
        <Skeleton w={180} h={20} />
        <Skeleton w={320} h={20} />
      </div>
      <div className="page-reports__skeleton-kpis">
        {Array.from({ length: 4 }).map((_, index) => (
          <div className="page-reports__skeleton-card" key={index}>
            <Skeleton w="55%" h={13} />
            <Skeleton w="72%" h={30} />
            <Skeleton w="42%" h={12} />
          </div>
        ))}
      </div>
      <div className="page-reports__skeleton-panels">
        <div className="page-reports__skeleton-panel">
          <Skeleton w="38%" h={16} />
          <Skeleton h={220} radius={8} />
        </div>
        <div className="page-reports__skeleton-panel">
          <Skeleton w="48%" h={16} />
          <Skeleton h={220} radius={8} />
        </div>
      </div>
      <div className="page-reports__skeleton-panel">
        <Skeleton w="30%" h={16} />
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} h={14} w={92 - index * 6 + '%'} />
        ))}
      </div>
    </div>
  );
}
