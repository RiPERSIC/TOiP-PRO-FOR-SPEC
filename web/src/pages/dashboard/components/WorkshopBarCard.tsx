import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, EmptyState } from '../../../components/ui';
import type { WorkshopRequests } from '../../../types';
import { formatNumber } from '../../../utils/format';
import { workshopShortName } from './constants';
import { ChartLegend, ChartTooltip, resolveToken } from './chartKit';

export interface WorkshopBarCardProps {
  rows: WorkshopRequests[];
  onWorkshopClick: (workshopId: string) => void;
}

/** Сравнение созданных и выполненных заявок по цехам. */
export function WorkshopBarCard({ rows, onWorkshopClick }: WorkshopBarCardProps) {
  const createdColor = resolveToken('--primary');
  const completedColor = resolveToken('--success');
  const chartRows = rows.map((row) => ({
    workshopId: row.workshopId,
    name: workshopShortName(row.workshopId),
    created: row.created,
    completed: row.completed,
  }));

  const handleBarClick = (index: number) => {
    const row = rows[index];
    if (row) onWorkshopClick(row.workshopId);
  };

  return (
    <Card
      title="Заявки по цехам"
      subtitle="Создано и выполнено за текущий месяц · клик по столбцу — аналитика цеха"
    >
      {chartRows.length === 0 ? (
        <EmptyState title="Нет данных по цехам" description="За выбранный период заявок не найдено." />
      ) : (
        <>
          <div className="dash-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartRows} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barCategoryGap="26%">
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={8} />
                <YAxis allowDecimals={false} width={36} tickLine={false} axisLine={false} />
                <Tooltip
                  cursor={{ fill: 'var(--surface-3)' }}
                  content={<ChartTooltip valueFormatter={(value) => formatNumber(value) + ' заявок'} />}
                />
                <Bar
                  dataKey="created"
                  name="Создано"
                  fill={createdColor}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={40}
                  onClick={(_data: unknown, index: number) => handleBarClick(index)}
                >
                  {chartRows.map((row) => (
                    <Cell key={'created-' + row.workshopId} cursor="pointer" />
                  ))}
                </Bar>
                <Bar
                  dataKey="completed"
                  name="Выполнено"
                  fill={completedColor}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={40}
                  onClick={(_data: unknown, index: number) => handleBarClick(index)}
                >
                  {chartRows.map((row) => (
                    <Cell key={'completed-' + row.workshopId} cursor="pointer" />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ChartLegend
            items={[
              { label: 'Создано', color: 'var(--primary)' },
              { label: 'Выполнено', color: 'var(--success)' },
            ]}
          />
        </>
      )}
    </Card>
  );
}
