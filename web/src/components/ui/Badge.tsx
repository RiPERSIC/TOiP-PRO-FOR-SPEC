import type { ReactNode } from 'react';
import './Badge.css';

export type BadgeColor = 'green' | 'red' | 'amber' | 'blue' | 'gray' | 'orange' | 'violet' | 'info';

export interface BadgeProps {
  color?: BadgeColor;
  children: ReactNode;
  className?: string;
  title?: string;
}

export function Badge({ color = 'gray', children, className, title }: BadgeProps) {
  return (
    <span
      className={['ui-badge', 'ui-badge--' + color, className ?? ''].filter(Boolean).join(' ')}
      title={title}
    >
      {children}
    </span>
  );
}
