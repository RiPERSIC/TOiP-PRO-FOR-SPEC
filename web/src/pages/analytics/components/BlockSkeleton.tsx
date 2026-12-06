import { Skeleton } from '../../../components/ui';

export interface BlockSkeletonProps {
  rows?: number;
  chartHeight?: number | null;
  donuts?: boolean;
}

/** Скелетон содержимого блока аналитики. */
export function BlockSkeleton({ rows = 4, chartHeight = 240, donuts = false }: BlockSkeletonProps) {
  return (
    <div className="an-skeleton" aria-busy="true">
      <Skeleton w="32%" h={18} />
      <Skeleton w="54%" h={12} />
      {donuts ? (
        <div className="an-skeleton__donuts">
          <Skeleton h={190} />
          <Skeleton h={190} />
        </div>
      ) : chartHeight !== null ? (
        <Skeleton h={chartHeight} />
      ) : null}
      {Array.from({ length: rows }).map((_, index) => (
        <div className="an-skeleton__row" key={index}>
          <Skeleton w="28%" h={14} />
          <Skeleton w="18%" h={14} />
          <Skeleton w="14%" h={14} />
          <Skeleton w="22%" h={14} />
        </div>
      ))}
    </div>
  );
}
