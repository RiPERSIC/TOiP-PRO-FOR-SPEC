import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, EmptyState } from '../../../components/ui';
import type { DailyRequestsPoint } from '../../../types';
import { formatDate, formatNumber } from '../../../utils/format';
import { ChartLegend, ChartTooltip, resolveToken } from './chartKit';

export interface DynamicsLineCardProps {
  points: DailyRequestsPoint[];
}

const dayTick = (value: string) => formatDate(value).slice(0, 5);

/** Динамика созданных и выполненных заявок за 30 дней. */
export function DynamicsLineCard({ points }: DynamicsLineCardProps) {
  const createdColor = resolveToken('--primary');
  const completedColor = resolveToken('--success');

  return (
    <Card
      title="Динамика заявок за 30 дней"
      subtitle="Созданные — сплошная линия, выполненные — пунктир"
    >
      {points.length === 0 ? (
        <EmptyState title="Нет данных за период" description="Динамика заявок за последние 30 дней пуста." />
      ) : (
        <>
          <div className="dash-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tickFormatter={dayTick}
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={26}
                />
                <YAxis allowDecimals={false} width={36} tickLine={false} axisLine={false} />
                <Tooltip
                  content={
                    <ChartTooltip
                      labelFormatter={(label) => formatDate(String(label))}
                      valueFormatter={(value, name) => formatNumber(value) + ' · ' + name}
                    />
                  }
                />
                <Line
                  type="monotone"
                  dataKey="created"
                  name="Создано"
                  stroke={createdColor}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 2 }}
                />
                <Line
                  type="monotone"
                  dataKey="completed"
                  name="Выполнено"
                  stroke={completedColor}
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                  activeDot={{ r: 4, strokeWidth: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <ChartLegend
            items={[
              { label: 'Создано', color: 'var(--primary)', shape: 'line' },
              { label: 'Выполнено', color: 'var(--success)', shape: 'line', dashed: true },
            ]}
          />
        </>
      )}
    </Card>
  );
}
