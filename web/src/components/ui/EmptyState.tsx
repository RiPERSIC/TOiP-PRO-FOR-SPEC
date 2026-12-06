import type { ReactNode } from 'react';
import { IconClipboard } from './icons';
import './EmptyState.css';

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, action, icon, className }: EmptyStateProps) {
  return (
    <div className={['ui-empty', className ?? ''].filter(Boolean).join(' ')}>
      <span className="ui-empty__icon" aria-hidden="true">
        {icon ?? <IconClipboard size={28} />}
      </span>
      <div className="ui-empty__title">{title}</div>
      {description !== undefined ? <div className="ui-empty__description">{description}</div> : null}
      {action !== undefined ? <div className="ui-empty__action">{action}</div> : null}
    </div>
  );
}
