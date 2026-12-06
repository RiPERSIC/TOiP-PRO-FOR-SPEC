import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { SliceItem } from '../../../types';
import { formatNumber } from '../../../utils/format';
import { resolveColor, TOOLTIP_STYLE } from './chartUtils';

interface DonutPanelProps {
  data: SliceItem[];
  colors: string[];
}

/** Кольцевая диаграмма с собственной легендой — компактно и читаемо в печати. */
export function DonutPanel({ data, colors }: DonutPanelProps) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  const palette = colors.map((color) => resolveColor(color));

  if (total <= 0) {
    return <div className="page-reports__chart-empty">Нет данных за период</div>;
  }

  return (
    <div className="page-reports__donut">
      <div className="page-reports__donut-chart">
        <ResponsiveContainer width="100%" height={210}>
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="label"
              innerRadius="58%"
              outerRadius="86%"
              paddingAngle={2}
              stroke={resolveColor('var(--surface)')}
              strokeWidth={2}
              isAnimationActive={false}
            >
              {data.map((entry, index) => (
                <Cell key={entry.label} fill={palette[index % palette.length]} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value) => [formatNumber(Number(value)), 'Заявок']}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="page-reports__legend">
        {data.map((item, index) => (
          <li key={item.label}>
            <span
              className="page-reports__legend-dot"
              style={{ background: palette[index % palette.length] }}
              aria-hidden="true"
            />
            <span className="page-reports__legend-label">{item.label}</span>
            <span className="page-reports__legend-value">{formatNumber(item.value)}</span>
            <span className="page-reports__legend-pct">
              {formatNumber(total ? (item.value / total) * 100 : 0, 1)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
