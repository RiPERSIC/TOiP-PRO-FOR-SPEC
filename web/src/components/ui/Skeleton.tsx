import type { CSSProperties } from 'react';
import './Skeleton.css';

export interface SkeletonProps {
  w?: string | number;
  h?: string | number;
  className?: string;
  radius?: string | number;
}

export function Skeleton({ w = '100%', h = 14, className, radius }: SkeletonProps) {
  const style: CSSProperties = { width: w, height: h };
  if (radius !== undefined) style.borderRadius = radius;

  return (
    <span
      className={['ui-skeleton', className ?? ''].filter(Boolean).join(' ')}
      style={style}
      aria-hidden="true"
    />
  );
}
