import type { ReactNode } from 'react';

/** Значение CSS-переменной токена — для SVG-атрибутов recharts (var() там не работает). */
export function resolveToken(name: string, fallback = 'currentColor'): string {
  if (typeof window === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

export interface ChartTooltipEntry {
  name?: string;
  value?: string | number;
  color?: string;
}

export interface ChartTooltipProps {
  active?: boolean;
  payload?: ChartTooltipEntry[];
  label?: string | number;
  labelFormatter?: (label: string | number) => string;
  valueFormatter?: (value: number, name: string) => ReactNode;
}

/** Единый тултип для графиков дашборда (цвета — из токенов через CSS). */
export function ChartTooltip({
  active,
  payload,
  label,
  labelFormatter,
  valueFormatter,
}: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const hasLabel = label !== undefined && label !== null && label !== '';

  return (
    <div className="dash-tooltip">
      {hasLabel ? (
        <div className="dash-tooltip__label">
          {labelFormatter ? labelFormatter(label as string | number) : String(label)}
        </div>
      ) : null}
      {payload.map((entry, index) => {
        const numeric = typeof entry.value === 'number' ? entry.value : Number(entry.value);
        return (
          <div className="dash-tooltip__row" key={String(entry.name ?? index) + '-' + index}>
            <span className="dash-tooltip__dot" style={{ background: entry.color }} aria-hidden="true" />
            <span className="dash-tooltip__name">{entry.name}</span>
            <span className="dash-tooltip__value">
              {valueFormatter && Number.isFinite(numeric)
                ? valueFormatter(numeric, entry.name ?? '')
                : entry.value}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export interface LegendItem {
  label: string;
  color: string;
  value?: ReactNode;
  shape?: 'dot' | 'line';
  dashed?: boolean;
}

export interface ChartLegendProps {
  items: LegendItem[];
  className?: string;
  onItemClick?: (index: number) => void;
}

/** Легенда графика на HTML (не зависит от SVG-атрибутов). */
export function ChartLegend({ items, className, onItemClick }: ChartLegendProps) {
  return (
    <ul className={['dash-legend', className ?? ''].filter(Boolean).join(' ')}>
      {items.map((item, index) => {
        const content = (
          <>
            {item.shape === 'line' ? (
              <span
                className={['dash-legend__line', item.dashed ? 'is-dashed' : ''].filter(Boolean).join(' ')}
                style={{ color: item.color }}
                aria-hidden="true"
              />
            ) : (
              <span className="dash-legend__dot" style={{ background: item.color }} aria-hidden="true" />
            )}
            <span className="dash-legend__label">{item.label}</span>
            {item.value !== undefined ? <span className="dash-legend__value">{item.value}</span> : null}
          </>
        );
        return (
          <li className="dash-legend__item" key={item.label + '-' + index}>
            {onItemClick ? (
              <button type="button" className="dash-legend__button" onClick={() => onItemClick(index)}>
                {content}
              </button>
            ) : (
              content
            )}
          </li>
        );
      })}
    </ul>
  );
}
