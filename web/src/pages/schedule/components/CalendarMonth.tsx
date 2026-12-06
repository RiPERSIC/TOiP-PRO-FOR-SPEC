import { useMemo } from 'react';
import { Button, ErrorState, Skeleton } from '../../../components/ui';
import { IconChevronLeft, IconChevronRight } from '../../../components/ui/icons';
import { SCHEDULE_STATUS_LABELS } from '../../../types';
import {
  TODAY_DAY,
  formatDayLong,
  formatMonth,
  isWeekend,
  toDayString,
} from './date';
import type { ScheduleRow } from './types';
import { MARKER_PRIORITY } from './types';

interface CalendarMonthProps {
  month: Date;
  entries: ScheduleRow[];
  selectedDay: string | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onSelectDay: (day: string) => void;
}

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

interface CalendarCell {
  date: Date;
  day: string;
  inMonth: boolean;
}

export function CalendarMonth({
  month,
  entries,
  selectedDay,
  loading,
  error,
  onRetry,
  onPrev,
  onNext,
  onToday,
  onSelectDay,
}: CalendarMonthProps) {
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
    const map = new Map<string, ScheduleRow[]>();
    for (const entry of entries) {
      const list = map.get(entry.plannedDate);
      if (list) list.push(entry);
      else map.set(entry.plannedDate, [entry]);
    }
    for (const [day, list] of map) {
      map.set(
        day,
        list.slice().sort((left, right) => MARKER_PRIORITY[left.status] - MARKER_PRIORITY[right.status]),
      );
    }
    return map;
  }, [entries]);

  return (
    <div className="page-schedule-calendar">
      <div className="page-schedule-calendar__head">
        <div className="page-schedule-calendar__heading">
          <span className="page-schedule-calendar__eyebrow">Плановое обслуживание</span>
          <h2 className="page-schedule-calendar__month">{formatMonth(month)}</h2>
          <span className="page-schedule-calendar__count">
            {entries.length > 0 ? 'Записей в месяце: ' + entries.length : 'Записей в месяце нет'}
          </span>
        </div>
        <div className="page-schedule-calendar__nav">
          <Button
            variant="secondary"
            size="sm"
            icon={<IconChevronLeft size={16} />}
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
            icon={<IconChevronRight size={16} />}
            onClick={onNext}
            aria-label="Следующий месяц"
            title="Следующий месяц"
          />
        </div>
      </div>

      <div className="page-schedule-calendar__weekdays" aria-hidden="true">
        {WEEKDAYS.map((weekday) => (
          <span key={weekday} className="page-schedule-calendar__weekday">
            {weekday}
          </span>
        ))}
      </div>

      {loading ? (
        <div className="page-schedule-calendar__skeleton" aria-label="Загрузка календаря">
          {cells.map((cell) => (
            <Skeleton key={cell.day} h={68} radius="var(--radius-sm)" />
          ))}
        </div>
      ) : error ? (
        <ErrorState
          className="page-schedule-calendar__error"
          title="Не удалось загрузить календарь"
          message={error}
          onRetry={onRetry}
        />
      ) : (
        <div className="page-schedule-calendar__grid" role="grid" aria-label={'Календарь ТО, ' + formatMonth(month)}>
          {cells.map((cell) => {
            const markers = cell.inMonth ? markersByDay.get(cell.day) ?? [] : [];
            const visibleMarkers = markers.slice(0, 3);
            const selected = cell.inMonth && selectedDay === cell.day;
            const today = cell.inMonth && cell.day === TODAY_DAY;
            const classes = [
              'page-schedule-calendar__day',
              cell.inMonth ? '' : 'is-outside',
              isWeekend(cell.date) && cell.inMonth ? 'is-weekend' : '',
              today ? 'is-today' : '',
              selected ? 'is-selected' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <button
                key={cell.day}
                type="button"
                role="gridcell"
                className={classes}
                disabled={!cell.inMonth}
                aria-pressed={selected}
                aria-label={
                  formatDayLong(cell.day) + ', записей: ' + markers.length
                }
                onClick={() => onSelectDay(cell.day)}
              >
                <span className="page-schedule-calendar__day-num">{cell.date.getDate()}</span>
                {visibleMarkers.length > 0 ? (
                  <span className="page-schedule-calendar__markers">
                    {visibleMarkers.map((entry) => (
                      <span
                        key={entry.id}
                        className={'page-schedule-calendar__dot is-' + entry.status}
                        title={SCHEDULE_STATUS_LABELS[entry.status]}
                      />
                    ))}
                    {markers.length > 3 ? (
                      <span className="page-schedule-calendar__more">+{markers.length - 3}</span>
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
