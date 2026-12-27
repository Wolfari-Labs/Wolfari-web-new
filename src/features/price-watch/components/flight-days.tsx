import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CalendarDays } from '@/components/brand/icons';
import { Glide } from '@/components/ui/glide';
import { MonthCalendar } from '@/components/ui/month-calendar';
import { addDays, holidayMap } from '@/features/trips/trip-calendar-model';
import { intlLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { flightDays, nearTrip, type TripDays } from '../flight-days-model';
import { formatFlightDay } from '../format';
import { PlaneMark } from './city-pair';

const asDate = (day: string) => new Date(`${day}T00:00:00Z`);
const still = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const chip =
  'inline-flex min-h-10 items-center gap-2 rounded-full border border-border px-3 text-[13px] font-semibold whitespace-nowrap transition-colors hover:bg-surface-muted aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary-soft-foreground sm:px-3.5 sm:text-sm';

/**
 * Picks the flight day around the trip: a row of days with the trip's own days shaded, shortcuts
 * to its first and last day, and the whole month for anything further away.
 */
export function FlightDays({
  label,
  value,
  onChange,
  min,
  trip,
  oneWay,
  error,
}: {
  label: string;
  value: string;
  onChange: (day: string) => void;
  /** Days before this cannot be picked. */
  min: string;
  trip: TripDays;
  /** A one-way ticket may be the flight home, so the trip's last day gets a shortcut too. */
  oneWay: boolean;
  error?: string;
}) {
  const { t, i18n } = useTranslation();
  const locale = intlLocale(i18n.language);
  const labelId = useId();
  const errorId = useId();
  const strip = useRef<HTMLDivElement>(null);
  const [month, setMonth] = useState(false);
  const days = flightDays(min, trip, value);
  const target = value || (days.includes(trip.first) ? trip.first : (days[0] ?? min));
  const [focusDay, setFocusDay] = useState(target);
  const tabbable = days.includes(focusDay) ? focusDay : (days[0] ?? min);
  const near = value ? nearTrip(value, trip) : null;
  const weekdays = t('datePicker.weekdays').split(',');
  const short = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'numeric',
    timeZone: 'UTC',
  });
  const dayMonth = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  // The month as it reads inside a date ("thg 1"), shorter than its name on its own ("Tháng 1").
  const monthName = (day: string) =>
    dayMonth.formatToParts(asDate(day)).find((part) => part.type === 'month')?.value;
  const fullDate = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' });
  const shortcuts = [
    { key: 'departure' as const, day: trip.first, turn: '-rotate-24' },
    ...(oneWay && trip.last !== trip.first
      ? [{ key: 'return' as const, day: trip.last, turn: 'rotate-24' }]
      : []),
  ].filter(({ day }) => day >= min);

  /** Brings a day to the middle, unless it can already be seen clear of the two arrows. */
  function reveal(day: string, smooth: boolean) {
    const row = strip.current;
    const button = row?.querySelector<HTMLElement>(`[data-day="${day}"]`);
    if (!row || !button) return;
    const left = button.offsetLeft - row.scrollLeft;
    if (smooth && left >= 56 && left + button.offsetWidth <= row.clientWidth - 56) return;
    row.scrollTo?.({
      left: button.offsetLeft - (row.clientWidth - button.offsetWidth) / 2,
      behavior: smooth && !still() ? 'smooth' : 'instant',
    });
  }

  const revealTarget = useRef(reveal);
  useEffect(() => {
    revealTarget.current = reveal;
  });
  // Opens on the chosen day (or the trip), then follows the shortcuts.
  const settled = useRef(false);
  useLayoutEffect(() => {
    if (month) {
      settled.current = false;
      return;
    }
    revealTarget.current(target, settled.current);
    settled.current = true;
  }, [target, month]);

  function pick(day: string) {
    onChange(day);
    setFocusDay(day);
  }

  function slide(by: number) {
    const row = strip.current;
    row?.scrollBy?.({ left: by * row.clientWidth * 0.6, behavior: still() ? 'instant' : 'smooth' });
  }

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = addDays(focusDay, step);
    if (!days.includes(next)) return;
    setFocusDay(next);
    strip.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus();
  }

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={error ? errorId : undefined}
      className="grid min-w-0 grid-cols-1 gap-3"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span id={labelId} className="text-sm font-semibold">
          {label}
        </span>
        {value && (
          <span className="text-[17px] leading-6 font-bold text-primary">
            {formatFlightDay(value, i18n.language)}
          </span>
        )}
        {near && (
          <span
            aria-live="polite"
            className="w-full text-[13px] text-muted-foreground sm:ml-auto sm:w-auto"
          >
            {t(`priceWatch.form.near.${near.kind}`, near)}
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {shortcuts.map(({ key, day, turn }) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === day}
            onClick={() => pick(day)}
            className={chip}
          >
            <PlaneMark className={cn('size-4.5 text-primary', turn)} />
            {t(`priceWatch.form.shortcut.${key}`, { day: short.format(asDate(day)) })}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={month}
          aria-label={t('priceWatch.form.wholeMonth')}
          title={t('priceWatch.form.wholeMonth')}
          onClick={() => setMonth(!month)}
          className={cn(chip, 'ml-auto')}
        >
          <CalendarDays className="size-4.5" aria-hidden="true" />
          <span className="hidden sm:inline">{t('priceWatch.form.wholeMonth')}</span>
        </button>
      </div>

      {month ? (
        <div className="motion-safe:animate-fade-in">
          <MonthCalendar
            value={value}
            start={target}
            onPick={pick}
            min={min}
            highlight={trip}
            tone="primary"
          />
        </div>
      ) : (
        <div className="relative -mx-4 sm:-mx-6">
          {([-1, 1] as const).map((by) => {
            const Icon = by < 0 ? ChevronLeft : ChevronRight;
            return (
              <button
                key={by}
                type="button"
                tabIndex={-1}
                aria-label={t(by < 0 ? 'priceWatch.form.earlier' : 'priceWatch.form.later')}
                onClick={() => slide(by)}
                className={cn(
                  'absolute top-[25px] z-10 hidden size-9 place-items-center rounded-full border border-border bg-surface shadow-[0_2px_8px_rgb(15_58_69/0.12)] hover:bg-surface-muted sm:grid',
                  by < 0 ? 'left-2.5' : 'right-2.5',
                )}
              >
                <Icon className="size-4.5" aria-hidden="true" />
              </button>
            );
          })}
          <div
            ref={strip}
            className="relative [scrollbar-width:none] overflow-x-auto sm:[mask-image:linear-gradient(90deg,transparent_20px,#000_64px_calc(100%-64px),transparent_calc(100%-20px))]"
          >
            <div className="relative isolate flex w-max px-4 sm:px-6">
              <Glide className="rounded-[18px] bg-primary shadow-[0_6px_16px_color-mix(in_oklab,var(--color-primary)_30%,transparent)]" />
              {days.map((day, index) => {
                const chosen = day === value;
                const holiday = holidayMap(Number(day.slice(0, 4))).get(day);
                const weekday = weekdays[(asDate(day).getUTCDay() + 6) % 7];
                const name = [
                  fullDate.format(asDate(day)),
                  holiday && t(`dashboard.calendar.holidays.${holiday.id}`),
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <button
                    key={day}
                    type="button"
                    data-day={day}
                    tabIndex={day === tabbable ? 0 : -1}
                    aria-label={name}
                    aria-pressed={chosen}
                    aria-invalid={error && day === tabbable ? true : undefined}
                    title={holiday ? name : undefined}
                    onClick={() => pick(day)}
                    onFocus={() => setFocusDay(day)}
                    onKeyDown={moveFocus}
                    className={cn(
                      'relative grid h-[86px] w-[58px] content-center justify-items-center gap-px rounded-[18px] text-[13px] leading-[18px] text-muted-foreground transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                      day >= trip.first && day <= trip.last
                        ? 'before:absolute before:inset-0 before:-z-20 before:bg-primary-soft'
                        : 'hover:bg-surface-muted',
                      day === trip.first && 'before:rounded-l-[18px]',
                      day === trip.last && 'before:rounded-r-[18px]',
                      holiday && 'text-danger',
                      chosen && 'text-primary-foreground hover:bg-transparent',
                    )}
                  >
                    <span>{weekday}</span>
                    <span
                      className={cn(
                        'text-[21px] leading-7 font-bold tabular-nums',
                        !holiday && !chosen && 'text-ink',
                      )}
                    >
                      {Number(day.slice(8))}
                    </span>
                    <span className="grid h-[18px] place-items-center font-semibold whitespace-nowrap">
                      {chosen ? (
                        <PlaneMark className="size-5" />
                      ) : index === 0 || day.endsWith('-01') ? (
                        monthName(day)
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {error && (
        <p id={errorId} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
