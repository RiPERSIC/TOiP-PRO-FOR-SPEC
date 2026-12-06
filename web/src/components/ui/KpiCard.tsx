import type { KeyboardEvent, ReactNode } from 'react';
import './KpiCard.css';

export type KpiTrend = 'up' | 'down' | 'flat';
export type KpiTone = 'default' | 'success' | 'warning' | 'danger';

export interface KpiCardProps {
  title: string;
  value: ReactNode;
  subtitle?: ReactNode;
  trend?: KpiTrend;
  trendLabel?: string;
  tone?: KpiTone;
  icon?: ReactNode;
  onClick?: () => void;
  className?: string;
}

const TREND_SYMBOLS: Record<KpiTrend, string> = {
  up: '▲',
  down: '▼',
  flat: '—',
};

export function KpiCard({
  title,
  value,
  subtitle,
  trend,
  trendLabel,
  tone = 'default',
  onClick,
  className,
}: KpiCardProps) {
  const classes = [
    'ui-kpi',
    'ui-kpi--' + tone,
    onClick ? 'ui-kpi--clickable' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const trendTone = tone === 'default' ? (trend === 'up' ? 'danger' : trend === 'down' ? 'success' : 'flat') : tone;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!onClick) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onClick();
    }
  };

  return (
    <div
      className={classes}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      <div className="ui-kpi__head">
        <span className="ui-kpi__title">{title}</span>
      </div>
      <div className="ui-kpi__value">{value}</div>
      {subtitle !== undefined || trend !== undefined ? (
        <div className="ui-kpi__foot">
          {trend !== undefined ? (
            <span className={'ui-kpi__trend ui-kpi__trend--' + trendTone}>
              <span aria-hidden="true">{TREND_SYMBOLS[trend]}</span>
              {trendLabel !== undefined ? <span>{trendLabel}</span> : null}
            </span>
          ) : null}
          {subtitle !== undefined ? <span className="ui-kpi__subtitle">{subtitle}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
