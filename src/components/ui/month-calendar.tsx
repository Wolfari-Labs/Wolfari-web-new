import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, holidayMap, monthGrid, toDay } from '@/features/trips/trip-calendar-model';
import { intlLocale } from '@/lib/format';
import { cn } from '@/lib/utils';

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

/**
 * One month of days to pick from, with arrows to the other months and Vietnamese holidays in red.
 * It opens at `start`; days are YYYY-MM-DD.
 */
export function MonthCalendar({
  value,
  start,
  onPick,
  min,
  rangeStart,
  rangeEnd,
  highlight,
  tone = 'ink',
}: {
  value: string;
  start: string;
  onPick: (day: string) => void;
  /** Days before this cannot be picked. */
  min?: string;
  /** The other end of a range, so the days between are shaded. */
  rangeStart?: string;
  rangeEnd?: string;
  /** Days marked with a soft band whatever is chosen, such as the days of the trip. */
  highlight?: { first: string; last: string };
  tone?: 'ink' | 'primary';
}) {
  const { t, i18n } = useTranslation();
  const locale = intlLocale(i18n.language);
  const today = toDay(new Date());
  const [month, setMonth] = useState(() => start.slice(0, 7));
  const [focusDay, setFocusDay] = useState(start);

  const [year, monthIndex] = [Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1];
  const holidays = holidayMap(year);
  const title = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(asDate(`${month}-01`));
  const fullDate = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' });
  const weekdays = t('datePicker.weekdays').split(',');
  const tabbable = focusDay.startsWith(month) ? focusDay : `${month}-01`;

  function shiftMonth(by: number) {
    const date = new Date(Date.UTC(year, monthIndex + by, 1));
    setMonth(date.toISOString().slice(0, 7));
  }

  /** Arrow keys walk the days, crossing into the next or previous month. */
  function moveFocus(event: KeyboardEvent<HTMLButtonElement>) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!step) return;
    event.preventDefault();
    const grid = event.currentTarget.closest('[role="grid"]');
    const next = addDays(focusDay, step);
    setFocusDay(next);
    setMonth(next.slice(0, 7));
    requestAnimationFrame(() =>
      grid?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus(),
    );
  }

  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          aria-label={t('datePicker.previous')}
          className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
        <p className="text-base font-bold first-letter:uppercase" aria-live="polite">
          {title}
        </p>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          aria-label={t('datePicker.next')}
          className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted"
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div role="grid" aria-label={title}>
        <div role="row" className="grid grid-cols-7">
          {weekdays.map((weekday, index) => (
            <span
              key={index}
              role="columnheader"
              className="grid h-8 place-items-center text-xs font-semibold text-muted-foreground"
            >
              {weekday}
            </span>
          ))}
        </div>
        {monthGrid(year, monthIndex).map((week, row) => (
          <div key={row} role="row" className="grid grid-cols-7">
            {week.map((day, column) => {
              if (!day) return <span key={column} role="gridcell" />;
              const holiday = holidays.get(day);
              const disabled = Boolean(min && ISO.test(min) && day < min);
              const selected = day === value;
              const inRange =
                !selected &&
                rangeStart !== undefined &&
                rangeEnd !== undefined &&
                ISO.test(rangeStart) &&
                ISO.test(rangeEnd) &&
                day > rangeStart &&
                day < rangeEnd;
              const edge = !selected && (day === rangeStart || day === rangeEnd);
              const marked = highlight && day >= highlight.first && day <= highlight.last;
              const name = [
                fullDate.format(asDate(day)),
                holiday && t(`dashboard.calendar.holidays.${holiday.id}`),
              ]
                .filter(Boolean)
                .join(' · ');
              return (
                <span
                  key={day}
                  role="gridcell"
                  className="relative isolate grid place-items-center py-0.5"
                >
                  {marked && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute inset-x-0 inset-y-1 -z-10 bg-primary-soft',
                        day === highlight.first && 'left-[calc(50%-1.25rem)] rounded-l-full',
                        day === highlight.last && 'right-[calc(50%-1.25rem)] rounded-r-full',
                      )}
                    />
                  )}
                  <button
                    type="button"
                    data-day={day}
                    disabled={disabled}
                    tabIndex={day === tabbable ? 0 : -1}
                    aria-label={name}
                    aria-pressed={selected}
                    title={holiday ? name : undefined}
                    onClick={() => onPick(day)}
                    onFocus={() => setFocusDay(day)}
                    onKeyDown={moveFocus}
                    className={cn(
                      'relative grid size-10 place-items-center rounded-lg text-sm font-medium transition-colors hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-35',
                      tone === 'primary' && 'rounded-full font-semibold',
                      holiday && 'text-danger',
                      inRange && 'rounded-none bg-primary-soft text-primary-soft-foreground',
                      edge && 'bg-primary-soft font-bold text-primary-soft-foreground',
                      day === today && !selected && 'font-bold ring-1 ring-border ring-inset',
                      selected &&
                        (tone === 'primary'
                          ? 'bg-primary font-bold text-primary-foreground hover:bg-primary'
                          : 'bg-ink font-bold text-surface hover:bg-ink'),
                    )}
                  >
                    {Number(day.slice(8))}
                    {holiday && !selected && (
                      <span
                        className="absolute bottom-1 size-1 rounded-full bg-danger"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
