import type { ReactNode } from 'react';
import './Card.css';

export interface CardProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  className?: string;
  padded?: boolean;
}

export function Card({
  title,
  subtitle,
  actions,
  footer,
  children,
  className,
  padded = true,
}: CardProps) {
  const hasHead = title !== undefined || subtitle !== undefined || actions !== undefined;
  return (
    <section className={['ui-card', className ?? ''].filter(Boolean).join(' ')}>
      {hasHead ? (
        <header className="ui-card__head">
          <div className="ui-card__heading">
            {title !== undefined ? <h3 className="ui-card__title">{title}</h3> : null}
            {subtitle !== undefined ? <div className="ui-card__subtitle">{subtitle}</div> : null}
          </div>
          {actions !== undefined ? <div className="ui-card__actions">{actions}</div> : null}
        </header>
      ) : null}
      <div className={['ui-card__body', padded ? '' : 'ui-card__body--flush'].filter(Boolean).join(' ')}>
        {children}
      </div>
      {footer !== undefined ? <footer className="ui-card__footer">{footer}</footer> : null}
    </section>
  );
}
