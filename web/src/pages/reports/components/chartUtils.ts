/** Разрешает CSS-переменную дизайн-токена в конкретный цвет для SVG-атрибутов Recharts. */
export function resolveColor(value: string): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') return value;
  const match = /^var\((--[\w-]+)\)$/.exec(value.trim());
  if (!match) return value;
  const resolved = getComputedStyle(document.documentElement).getPropertyValue(match[1]).trim();
  return resolved || value;
}

export function shortLabel(value: string, max = 26): string {
  if (value.length <= max) return value;
  return value.slice(0, max - 1).trimEnd() + '…';
}

const chartTooltipStyle = {
  background: 'var(--surface)',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius-sm)',
  boxShadow: 'var(--shadow-2)',
  color: 'var(--text)',
  fontSize: 'var(--fs-sm)',
};

export const TOOLTIP_STYLE = chartTooltipStyle;
