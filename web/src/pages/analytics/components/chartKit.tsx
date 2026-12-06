import type { ReactNode } from 'react';

/** Значение CSS-переменной токена — для SVG-атрибутов recharts (var() там не работает). */
export function resolveToken(name: string, fallback = 'currentColor'): string {
  if (typeof window === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

/** «var(--primary)» → конкретное значение токена. */
export function resolveColor(value: string): string {
  const match = /^var\((--[\w-]+)\)$/.exec(value.trim());
  return match ? resolveToken(match[1], value) : value;
}

export function shortLabel(value: string, max = 26): string {
  if (value.length <= max) return value;
  return value.slice(0, max - 1).trimEnd() + '…';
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

/** Единый тултип для графиков аналитики. */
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
    <div className="an-tooltip">
      {hasLabel ? (
        <div className="an-tooltip__label">
          {labelFormatter ? labelFormatter(label as string | number) : String(label)}
        </div>
      ) : null}
      {payload.map((entry, index) => {
        const numeric = typeof entry.value === 'number' ? entry.value : Number(entry.value);
        return (
          <div className="an-tooltip__row" key={String(entry.name ?? index) + '-' + index}>
            <span className="an-tooltip__dot" style={{ background: entry.color }} aria-hidden="true" />
            <span className="an-tooltip__name">{entry.name}</span>
            <span className="an-tooltip__value">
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
}

export interface ChartLegendProps {
  items: LegendItem[];
  className?: string;
}

/** Легенда графика на HTML. */
export function ChartLegend({ items, className }: ChartLegendProps) {
  return (
    <ul className={['an-legend', className ?? ''].filter(Boolean).join(' ')}>
      {items.map((item, index) => (
        <li className="an-legend__item" key={item.label + '-' + index}>
          <span className="an-legend__dot" style={{ background: item.color }} aria-hidden="true" />
          <span className="an-legend__label" title={item.label}>
            {item.label}
          </span>
          {item.value !== undefined ? <span className="an-legend__value">{item.value}</span> : null}
        </li>
      ))}
    </ul>
  );
}
