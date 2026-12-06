import { useMemo } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { Card, EmptyState } from '../../../components/ui';
import { EQUIPMENT_STATUS_LABELS } from '../../../types';
import type { EquipmentStatus, EquipmentStatusSlice } from '../../../types';
import { equipmentStatusColor } from '../../../utils/status';
import { formatNumber } from '../../../utils/format';
import { ChartLegend, ChartTooltip, resolveToken } from './chartKit';
import type { LegendItem } from './chartKit';

export interface StatusDonutCardProps {
  slices: EquipmentStatusSlice[];
  onSliceClick: (status: EquipmentStatus) => void;
}

/** Donut «Распределение оборудования по статусам» с drill-down в список единиц. */
export function StatusDonutCard({ slices, onSliceClick }: StatusDonutCardProps) {
  const total = slices.reduce((sum, slice) => sum + slice.count, 0);
  const data = slices.filter((slice) => slice.count > 0);
  const surface = resolveToken('--surface');
  const legend: LegendItem[] = slices.map((slice) => ({
    label: EQUIPMENT_STATUS_LABELS[slice.status],
    color: equipmentStatusColor(slice.status),
    value: formatNumber(slice.count) + (total > 0 ? ' · ' + formatNumber((slice.count / total) * 100) + '%' : ''),
  }));

  const chart = useMemo(
    () => (
      <div className="dash-donut">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="count"
              nameKey="status"
              innerRadius="58%"
              outerRadius="84%"
              paddingAngle={2}
              stroke={surface}
              strokeWidth={2}
              animationDuration={450}
            >
              {data.map((slice) => (
                <Cell
                  key={slice.status}
                  fill={resolveToken(equipmentStatusColor(slice.status).replace('var(', '').replace(')', ''))}
                  onClick={() => onSliceClick(slice.status)}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    onSliceClick(slice.status);
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={
                    EQUIPMENT_STATUS_LABELS[slice.status] +
                    ': ' +
                    formatNumber(slice.count) +
                    ' ед. Открыть список оборудования'
                  }
                  className="dash-donut__sector"
                />
              ))}
            </Pie>
            <Tooltip
              content={
                <ChartTooltip
                  labelFormatter={(label) =>
                    EQUIPMENT_STATUS_LABELS[label as EquipmentStatus] ?? String(label)
                  }
                  valueFormatter={(value) => formatNumber(value) + ' ед.'}
                />
              }
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
    ),
    [data, total, surface, onSliceClick],
  );

  return (
    <Card
      title="Распределение оборудования по статусам"
      subtitle="Нажмите на сектор или легенду, чтобы открыть список единиц"
    >
      {total === 0 || data.length === 0 ? (
        <EmptyState title="Нет данных об оборудовании" description="Список оборудования пуст." />
      ) : (
        <>
          <div className="dash-donut-wrap">{chart}</div>
          <ChartLegend
            items={legend}
            onItemClick={(index) => onSliceClick(slices[index].status)}
          />
        </>
      )}
    </Card>
  );
}
