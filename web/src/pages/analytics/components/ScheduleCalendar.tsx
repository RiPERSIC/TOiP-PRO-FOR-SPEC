import { useMemo } from 'react';
import { Button, ErrorState, Skeleton } from '../../../components/ui';
import { IconChevronLeft, IconChevronRight } from '../../../components/ui/icons';
import { SCHEDULE_STATUS_LABELS } from '../../../types';
import type { MaintenanceScheduleEntry, ScheduleStatus } from '../../../types';
import { TODAY_DAY, formatDayLong, formatMonthTitle, isWeekend, toDayString } from './types';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const STATUS_PRIORITY: ScheduleStatus[] = [
  'overdue',
  'done',
  'in_progress',
  'assigned',
  'planned',
  'canceled',
];

interface CalendarCell {
  date: Date;
  day: string;
  inMonth: boolean;
}

export interface ScheduleCalendarProps {
  month: Date;
  entries: MaintenanceScheduleEntry[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onSelectDay: (day: string) => void;
}

function dayStatus(entries: MaintenanceScheduleEntry[]): ScheduleStatus | null {
  return STATUS_PRIORITY.find((status) => entries.some((entry) => entry.status === status)) ?? null;
}

/** Календарь месяца с цветовой индикацией статусов ТО. */
export function ScheduleCalendar({
  month,
  entries,
  loading,
  error,
  onRetry,
  onPrev,
  onNext,
  onToday,
  onSelectDay,
}: ScheduleCalendarProps) {
  const cells = useMemo<CalendarCell[]>(() => {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const offset = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
    const totalDays = new Date(year, monthIndex + 1, 0).getDate();
    const totalCells = Math.max(35, Math.ceil((offset + totalDays) / 7) * 7);
    const result: CalendarCell[] = [];
    for (let index = 0; index < totalCells; index += 1) {
      const date = new Date(year, monthIndex, index - offset + 1, 12, 0, 0);
      result.push({
        date,
        day: toDayString(date),
        inMonth: date.getMonth() === monthIndex,
      });
    }
    return result;
  }, [month]);

  const markersByDay = useMemo(() => {
    const map = new Map<string, MaintenanceScheduleEntry[]>();
    for (const entry of entries) {
      const list = map.get(entry.plannedDate);
      if (list) list.push(entry);
      else map.set(entry.plannedDate, [entry]);
    }
    return map;
  }, [entries]);

  return (
    <div className="an-calendar">
      <div className="an-calendar__head">
        <div className="an-calendar__heading">
          <span className="an-calendar__eyebrow">Календарь ТО</span>
          <span className="an-calendar__title">{formatMonthTitle(month)}</span>
        </div>
        <div className="an-calendar__nav">
          <Button
            variant="secondary"
            size="sm"
            icon={<IconChevronLeft size={15} />}
            onClick={onPrev}
            aria-label="Предыдущий месяц"
            title="Предыдущий месяц"
          />
          <Button variant="secondary" size="sm" onClick={onToday}>
            Сегодня
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<IconChevronRight size={15} />}
            onClick={onNext}
            aria-label="Следующий месяц"
            title="Следующий месяц"
          />
        </div>
      </div>

      <div className="an-calendar__weekdays" aria-hidden="true">
        {WEEKDAYS.map((weekday) => (
          <span className="an-calendar__weekday" key={weekday}>
            {weekday}
          </span>
        ))}
      </div>

      {loading ? (
        <div className="an-calendar__grid" aria-label="Загрузка календаря">
          {cells.map((cell) => (
            <Skeleton key={cell.day} h={54} radius="var(--radius-sm)" />
          ))}
        </div>
      ) : error ? (
        <ErrorState title="Не удалось загрузить календарь" message={error} onRetry={onRetry} />
      ) : (
        <div className="an-calendar__grid" aria-label={'Календарь ТО, ' + formatMonthTitle(month)}>
          {cells.map((cell) => {
            const markers = cell.inMonth ? markersByDay.get(cell.day) ?? [] : [];
            const status = dayStatus(markers);
            const classes = [
              'an-calendar__day',
              cell.inMonth ? '' : 'is-outside',
              isWeekend(cell.date) && cell.inMonth ? 'is-weekend' : '',
              cell.day === TODAY_DAY && cell.inMonth ? 'is-today' : '',
              status ? 'is-' + status : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <button
                key={cell.day}
                type="button"
                className={classes}
                disabled={!cell.inMonth}
                onClick={() => onSelectDay(cell.day)}
                aria-label={formatDayLong(cell.day) + ', записей ТО: ' + markers.length}
              >
                <span className="an-calendar__day-num">{cell.date.getDate()}</span>
                {markers.length > 0 ? (
                  <span className="an-calendar__dots">
                    {markers.slice(0, 3).map((entry) => (
                      <span
                        key={entry.id}
                        className={'an-calendar__dot is-' + entry.status}
                        title={SCHEDULE_STATUS_LABELS[entry.status]}
                      />
                    ))}
                    {markers.length > 3 ? (
                      <span className="an-calendar__more">+{markers.length - 3}</span>
                    ) : null}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
