import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Modal,
  StatusBadge,
} from '../../../components/ui';
import type { BadgeColor, Column } from '../../../components/ui';
import type {
  Equipment,
  MaintenanceScheduleEntry,
  MaintenanceType,
  ScheduleCompletionRow,
  ScheduleStatus,
  WorkshopScheduleCompletion,
} from '../../../types';
import { chartToPng, exportToCsv, printBlock } from '../../../utils/export';
import type { ExportColumn } from '../../../utils/export';
import { formatNumber } from '../../../utils/format';
import { BlockSkeleton } from './BlockSkeleton';
import { ExportMenu } from './ExportMenu';
import { ChartTooltip, resolveToken } from './chartKit';
import { ScheduleCalendar } from './ScheduleCalendar';
import {
  TODAY_DAY,
  exportSuffix,
  formatDayLong,
  monthRange,
  monthStart,
  parseDay,
  shiftMonth,
  toDayString,
  workshopShortName,
} from './types';
import { useBlockQuery } from './useBlockQuery';
import type { QueryParams } from '../../../api/client';

export interface ScheduleBlockProps {
  query: QueryParams;
  refreshToken: number;
  periodLabel: string;
  equipmentMap: Map<string, Equipment>;
  typesMap: Map<string, MaintenanceType>;
}

interface SchedulePayload {
  rows: ScheduleCompletionRow[];
  byWorkshop: WorkshopScheduleCompletion[];
  calendar: MaintenanceScheduleEntry[];
}

const CALENDAR_LEGEND: { status: ScheduleStatus; label: string }[] = [
  { status: 'done', label: 'Выполнено' },
  { status: 'assigned', label: 'Назначено' },
  { status: 'overdue', label: 'Просрочено' },
  { status: 'planned', label: 'Запланировано' },
  { status: 'in_progress', label: 'Выполняется' },
];

function completionColor(pct: number, planned: number): BadgeColor {
  if (planned === 0) return 'gray';
  if (pct >= 90) return 'green';
  if (pct >= 70) return 'amber';
  return 'red';
}

/** Блок 4: план/факт ТО, календарь месяца и выполнение по цехам. */
export function ScheduleBlock({
  query,
  refreshToken,
  periodLabel,
  equipmentMap,
  typesMap,
}: ScheduleBlockProps) {
  const blockRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [month, setMonth] = useState<Date>(() => {
    const day = typeof query.to === 'string' ? query.to : TODAY_DAY;
    return parseDay(monthStart(day));
  });

  useEffect(() => {
    const day = typeof query.to === 'string' ? query.to : TODAY_DAY;
    setMonth(parseDay(monthStart(day)));
    setSelectedDay(null);
  }, [query.to]);

  const scheduleQuery = useBlockQuery<SchedulePayload>(
    '/analytics/schedule-completion',
    query,
    refreshToken,
  );

  const calendarRange = monthRange(toDayString(month));
  const calendarQuery = useBlockQuery<SchedulePayload>(
    '/analytics/schedule-completion',
    {
      from: calendarRange.from,
      to: calendarRange.to,
      workshopIds: query.workshopIds,
    },
    refreshToken,
  );

  const rows = scheduleQuery.data?.rows ?? [];
  const byWorkshop = scheduleQuery.data?.byWorkshop ?? [];
  const calendarEntries = calendarQuery.data?.calendar ?? [];
  const totalPlanned = rows.reduce((sum, row) => sum + row.planned, 0);
  const totalDone = rows.reduce((sum, row) => sum + row.done, 0);
  const totalPct = totalPlanned > 0 ? (totalDone / totalPlanned) * 100 : 0;

  const dayEntries = useMemo(
    () => (selectedDay ? calendarEntries.filter((entry) => entry.plannedDate === selectedDay) : []),
    [selectedDay, calendarEntries],
  );

  const successColor = resolveToken('--success');
  const warningColor = resolveToken('--warning');
  const dangerColor = resolveToken('--danger');
  const mutedColor = resolveToken('--text-faint');

  const barColor = (pct: number, planned: number): string => {
    if (planned === 0) return mutedColor;
    if (pct >= 90) return successColor;
    if (pct >= 70) return warningColor;
    return dangerColor;
  };

  const columns: Column<ScheduleCompletionRow>[] = [
    {
      key: 'type',
      header: 'Вид ТО',
      width: '30%',
      sortValue: (row) => typesMap.get(row.maintenanceTypeId)?.name ?? row.maintenanceTypeId,
      render: (row) => (
        <span className="an-cell-name">
          <span className="an-cell-name__main">
            <Badge color="blue">{row.maintenanceTypeId}</Badge>
          </span>
          <span className="an-cell-name__sub">
            {typesMap.get(row.maintenanceTypeId)?.name ?? '—'}
          </span>
        </span>
      ),
    },
    {
      key: 'planned',
      header: 'Запланировано',
      width: 130,
      align: 'right',
      sortValue: (row) => row.planned,
      render: (row) => formatNumber(row.planned),
    },
    {
      key: 'done',
      header: 'Выполнено',
      width: 120,
      align: 'right',
      sortValue: (row) => row.done,
      render: (row) => formatNumber(row.done),
    },
    {
      key: 'pct',
      header: 'Выполнение',
      width: 130,
      sortValue: (row) => row.pct,
      render: (row) => (
        <Badge color={completionColor(row.pct, row.planned)}>{formatNumber(row.pct)}%</Badge>
      ),
    },
    {
      key: 'overdue',
      header: 'Просрочено',
      width: 120,
      align: 'right',
      sortValue: (row) => row.overdue,
      render: (row) => (
        <span className={row.overdue > 0 ? 'an-danger' : 'an-muted'}>
          {formatNumber(row.overdue)}
        </span>
      ),
    },
  ];

  const chartData = byWorkshop.map((row) => ({
    ...row,
    label: workshopShortName(row.workshopId),
  }));

  const handleCsv = () => {
    const columnsCsv: ExportColumn<ScheduleCompletionRow>[] = [
      {
        key: 'maintenanceTypeId',
        header: 'Вид ТО',
        value: (row) => {
          const type = typesMap.get(row.maintenanceTypeId);
          return type ? row.maintenanceTypeId + ' · ' + type.name : row.maintenanceTypeId;
        },
      },
      { key: 'planned', header: 'Запланировано' },
      { key: 'done', header: 'Выполнено' },
      { key: 'pct', header: 'Выполнение, %' },
      { key: 'overdue', header: 'Просрочено' },
    ];
    exportToCsv('analytics-schedule-' + exportSuffix(query), columnsCsv, rows);
  };

  const handlePng = () =>
    chartToPng(chartRef.current, 'analytics-schedule-' + exportSuffix(query) + '.png');
  const handlePdf = () => printBlock(blockRef.current, 'Выполнение графика ТО · ' + periodLabel);

  return (
    <div className="an-block" ref={blockRef}>
      <Card
        title="Выполнение графика ТО"
        subtitle="План/факт по видам обслуживания, календарь месяца и выполнение по цехам"
        actions={
          <div className="an-block__actions">
            <Badge color={completionColor(totalPct, totalPlanned)}>
              {formatNumber(totalPct)}% выполнения
            </Badge>
            <ExportMenu onPng={handlePng} onCsv={handleCsv} onPdf={handlePdf} />
          </div>
        }
      >
        {scheduleQuery.error ? (
          <ErrorState message={scheduleQuery.error} onRetry={scheduleQuery.refresh} />
        ) : scheduleQuery.loading && !scheduleQuery.data ? (
          <BlockSkeleton rows={6} chartHeight={null} />
        ) : (
          <div className="an-schedule">
            <div className="an-block__table-head">
              <div>
                <h4 className="an-block__table-title">План / факт по видам ТО</h4>
                <span className="an-block__table-subtitle">
                  Запланировано: {formatNumber(totalPlanned)} · выполнено: {formatNumber(totalDone)}
                </span>
              </div>
            </div>

            {totalPlanned === 0 ? (
              <EmptyState
                title="Записей ТО за период нет"
                description="Измените период или цеха, чтобы увидеть план и факт обслуживания."
              />
            ) : (
              <DataTable
                columns={columns}
                rows={rows}
                rowKey={(row) => row.maintenanceTypeId}
                emptyText="Записей ТО нет"
                initialPageSize={10}
                pageSizeOptions={[10]}
              />
            )}

            <div className="an-schedule__grid">
              <div className="an-schedule__calendar">
                <ScheduleCalendar
                  month={month}
                  entries={calendarEntries}
                  loading={calendarQuery.loading}
                  error={calendarQuery.error}
                  onRetry={calendarQuery.refresh}
                  onPrev={() => {
                    setSelectedDay(null);
                    setMonth((current) => shiftMonth(current, -1));
                  }}
                  onNext={() => {
                    setSelectedDay(null);
                    setMonth((current) => shiftMonth(current, 1));
                  }}
                  onToday={() => {
                    setSelectedDay(null);
                    setMonth(parseDay(monthStart(TODAY_DAY)));
                  }}
                  onSelectDay={setSelectedDay}
                />
                <div className="an-calendar-legend">
                  {CALENDAR_LEGEND.map((item) => (
                    <span className="an-calendar-legend__item" key={item.status}>
                      <span
                        className={'an-calendar__dot is-' + item.status}
                        aria-hidden="true"
                      />
                      {item.label}
                    </span>
                  ))}
                </div>
              </div>

              <div className="an-schedule__chart">
                <div className="an-block__table-head">
                  <div>
                    <h4 className="an-block__table-title">Выполнение ТО по цехам, %</h4>
                    <span className="an-block__table-subtitle">
                      Доля выполненных записей от запланированных
                    </span>
                  </div>
                </div>
                {chartData.length === 0 ? (
                  <EmptyState title="Нет данных по цехам" description="За период записей ТО нет." />
                ) : (
                  <div className="an-chart an-chart--sm" ref={chartRef}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="label" tickLine={false} axisLine={false} />
                        <YAxis
                          width={42}
                          domain={[0, 100]}
                          tickLine={false}
                          axisLine={false}
                          tickFormatter={(value) => value + '%'}
                        />
                        <Tooltip
                          cursor={{ fill: 'var(--surface-3)' }}
                          content={
                            <ChartTooltip
                              labelFormatter={(label) => String(label)}
                              valueFormatter={(value) => formatNumber(value) + '%'}
                            />
                          }
                        />
                        <Bar dataKey="pct" name="Выполнение" radius={[4, 4, 0, 0]} barSize={34} animationDuration={500}>
                          {chartData.map((row) => (
                            <Cell
                              key={row.workshopId}
                              fill={barColor(row.pct, row.planned)}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Card>

      <Modal
        open={selectedDay !== null}
        onClose={() => setSelectedDay(null)}
        title={selectedDay ? 'ТО на ' + formatDayLong(selectedDay) : 'ТО на дату'}
        size="lg"
        footer={
          <Button variant="secondary" onClick={() => setSelectedDay(null)}>
            Закрыть
          </Button>
        }
      >
        {dayEntries.length === 0 ? (
          <EmptyState
            title="Записей нет"
            description="На эту дату обслуживание не запланировано."
          />
        ) : (
          <ul className="an-to-list">
            {dayEntries.map((entry) => {
              const equipment = equipmentMap.get(entry.equipmentId);
              const type = typesMap.get(entry.maintenanceTypeId);
              return (
                <li className="an-to-list__item" key={entry.id}>
                  <span className="an-to-list__main">
                    <Link
                      className="an-link an-to-list__name"
                      to={'/equipment/' + entry.equipmentId}
                    >
                      {equipment?.name ?? entry.equipmentId}
                    </Link>
                    <span className="an-to-list__meta">
                      {equipment
                        ? equipment.model + ' · ' + equipment.inventoryNumber
                        : entry.equipmentId}
                    </span>
                  </span>
                  <span className="an-to-list__type">
                    <Badge color="blue">{entry.maintenanceTypeId}</Badge>
                    <span>{type?.name ?? '—'}</span>
                  </span>
                  <StatusBadge status={entry.status} kind="schedule" />
                  <span className="an-to-list__links">
                    <Link className="an-link" to={'/equipment/' + entry.equipmentId}>
                      Оборудование
                    </Link>
                    <Link className="an-link" to="/schedule">
                      График ТО
                    </Link>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Modal>
    </div>
  );
}
