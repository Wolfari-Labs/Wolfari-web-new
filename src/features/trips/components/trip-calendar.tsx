import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, MousePointerClick, X } from 'lucide-react';
import { CalendarPlus } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { turnLeaves } from '@/lib/scene';
import { cn } from '@/lib/utils';
import type { Trip } from '../trips-repository';
import {
  addDays,
  dayCount,
  daysAway,
  hasLunarDates,
  holidayBlocks,
  holidayMap,
  isWeekend,
  monthGrid,
  toDay,
  tripDayMap,
  tripSpan,
  tripsInYear,
  type Day,
} from '../trip-calendar-model';
import { CreateTripDialog } from './create-trip-dialog';

const locale = (language: string) => (language === 'en' ? 'en-GB' : 'vi-VN');
const utc = (day: Day) => new Date(`${day}T00:00:00Z`);

function useDayFormats(language: string) {
  return useMemo(() => {
    const options = { timeZone: 'UTC' } as const;
    return {
      month: new Intl.DateTimeFormat(locale(language), { ...options, month: 'long' }),
      full: new Intl.DateTimeFormat(locale(language), {
        ...options,
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
      short: new Intl.DateTimeFormat(locale(language), {
        ...options,
        day: 'numeric',
        month: 'short',
      }),
    };
  }, [language]);
}

function SideCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-[22px] border border-border bg-surface p-5">
      <h3 className="mb-3 text-[11px] font-extrabold tracking-[0.14em] text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

export function TripCalendar({ trips }: { trips: Trip[] }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const formats = useDayFormats(i18n.language);
  const [today] = useState(() => toDay(new Date()));
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [month, setMonth] = useState(() => Number(today.slice(5, 7)) - 1);
  const [anchor, setAnchor] = useState<Day | null>(null);
  const [hover, setHover] = useState<Day | null>(null);
  const [picked, setPicked] = useState<{ first: Day; last: Day } | null>(null);
  const [review, setReview] = useState<{ first: Day; last?: Day } | null>(null);
  const overlaps = (first: Day, last: Day) =>
    trips.filter((trip) => {
      if (trip.lifecycle === 'ARCHIVED') return false;
      const span = tripSpan(trip);
      return span.first <= last && span.last >= first;
    });

  const entries = useMemo(() => tripsInYear(trips, year), [trips, year]);
  const byDay = useMemo(() => tripDayMap(entries), [entries]);
  const holidays = useMemo(() => holidayMap(year), [year]);
  const blocks = useMemo(() => holidayBlocks(year), [year]);
  const weekdays = t('dashboard.calendar.weekdays').split(',');
  const holidayDays = [...holidays.keys()].filter((day) => day.startsWith(`${year}-`)).length;
  const upcomingBlocks = blocks.filter((block) => block.to >= today);

  const selection =
    anchor === null
      ? null
      : (hover ?? anchor) < anchor
        ? { first: hover ?? anchor, last: anchor }
        : { first: anchor, last: hover ?? anchor };

  function changeYear(next: number) {
    turnLeaves(next > year ? 'next' : 'back', 12, () => {
      setYear(next);
      setHover(null);
      setMonth(next === thisYear ? Number(today.slice(5, 7)) - 1 : 0);
    });
  }

  function changeMonth(step: number) {
    const next = new Date(Date.UTC(year, month + step, 1));
    turnLeaves(step > 0 ? 'next' : 'back', 1, () => {
      setYear(next.getUTCFullYear());
      setMonth(next.getUTCMonth());
      setHover(null);
    });
  }

  function planRange(first: Day, last: Day) {
    setAnchor(null);
    setHover(null);
    if (overlaps(first, last).length) setReview({ first, last });
    else setPicked({ first, last });
  }

  function choose(day: Day) {
    const covering = byDay.get(day);
    if (anchor === null) {
      if (covering && covering.length > 1) {
        setReview({ first: day });
        return;
      }
      if (covering?.[0]) {
        void navigate(`/app/trips/${covering[0].trip.id}`);
        return;
      }
      setAnchor(day);
      setHover(day);
      return;
    }
    const range = day < anchor ? { first: day, last: anchor } : { first: anchor, last: day };
    planRange(range.first, range.last);
  }

  // Escape drops a half-picked range.
  useEffect(() => {
    if (!anchor) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setAnchor(null);
      setHover(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [anchor]);

  const holidayName = (ids: string[]) =>
    ids
      .map((id) => t(`dashboard.calendar.holidays.${id}` as 'dashboard.calendar.holidays.tet'))
      .join(' · ');

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <aside
        className="grid w-full min-w-0 shrink-0 grid-cols-1 gap-4 lg:sticky lg:top-24 lg:w-[300px]"
        aria-label={t('dashboard.calendar.title')}
      >
        <SideCard title={t('dashboard.calendar.year')}>
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => changeYear(year - 1)}
              aria-label={t('dashboard.calendar.prevYear')}
              className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <p className="text-[28px] font-extrabold tracking-[-0.03em] text-ink tabular-nums">
              {year}
            </p>
            <button
              type="button"
              onClick={() => changeYear(year + 1)}
              aria-label={t('dashboard.calendar.nextYear')}
              className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
            >
              <ChevronRight className="size-5" aria-hidden="true" />
            </button>
          </div>
          {year !== thisYear && (
            <Button
              variant="outline"
              size="sm"
              className="mt-3 w-full"
              onClick={() => changeYear(thisYear)}
            >
              {t('dashboard.calendar.thisYear')}
            </Button>
          )}
          <dl className="mt-4 grid grid-cols-3 divide-x divide-border rounded-2xl bg-surface-muted py-3 text-center">
            {[
              { label: t('dashboard.calendar.stats.trips'), value: entries.length },
              { label: t('dashboard.calendar.stats.days'), value: daysAway(byDay, year) },
              { label: t('dashboard.calendar.stats.holidays'), value: holidayDays },
            ].map((stat) => (
              <div key={stat.label} className="grid">
                <dt className="order-2 text-[11px] text-muted-foreground">{stat.label}</dt>
                <dd className="order-1 text-xl font-extrabold text-ink tabular-nums">
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>
        </SideCard>

        <SideCard title={t('dashboard.calendar.tripsTitle')}>
          {entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t('dashboard.calendar.noTrips', { year })}
            </p>
          ) : (
            <ul className="-mx-2 grid gap-0.5">
              {entries.map((entry) => (
                <li key={entry.trip.id}>
                  <Link
                    to={`/app/trips/${entry.trip.id}`}
                    className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-muted"
                  >
                    <span
                      className={cn('size-2.5 shrink-0 rounded-full', entry.tone.dot)}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                      {entry.trip.name}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {formats.short.formatRange(utc(entry.first), utc(entry.last))}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </SideCard>

        <SideCard title={t('dashboard.calendar.holidaysTitle')}>
          {upcomingBlocks.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('dashboard.calendar.noHolidays')}</p>
          ) : (
            <ul className="grid gap-2.5">
              {upcomingBlocks.map((block) => {
                const name = holidayName(block.ids);
                let covered = false;
                for (let day = block.first; day <= block.last; day = addDays(day, 1))
                  if (byDay.has(day)) covered = true;
                return (
                  <li
                    key={block.first}
                    className="grid min-w-0 grid-cols-[2.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-2"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-danger-soft text-xs leading-none font-extrabold text-danger">
                      {utc(block.first).getUTCDate()}/{utc(block.first).getUTCMonth() + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold break-words text-ink">{name}</p>
                      <p className="text-xs text-muted-foreground">
                        {formats.short.formatRange(utc(block.from), utc(block.to))} ·{' '}
                        {t('dashboard.calendar.daysOff', { count: dayCount(block.from, block.to) })}
                      </p>
                    </div>
                    {covered ? (
                      <span className="col-start-2 text-xs font-semibold text-success">
                        {t('dashboard.calendar.covered')}
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="col-start-2 justify-self-start"
                        aria-label={t('dashboard.calendar.planHolidayLabel', { name })}
                        onClick={() => planRange(block.from, block.to)}
                      >
                        {t('dashboard.calendar.planHoliday')}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            {hasLunarDates(year)
              ? t('dashboard.calendar.holidaysNote')
              : t('dashboard.calendar.noLunar', { year })}
          </p>
        </SideCard>

        <SideCard title={t('dashboard.calendar.legend')}>
          <ul className="grid grid-cols-2 gap-2 text-sm text-foreground">
            <li className="flex items-center gap-2">
              <span className="size-3.5 rounded-full bg-danger-soft ring-1 ring-danger/30" />
              {t('dashboard.calendar.legendHoliday')}
            </li>
            <li className="flex items-center gap-2">
              <span className="size-3.5 rounded-full bg-surface-muted" />
              {t('dashboard.calendar.legendWeekend')}
            </li>
            <li className="flex items-center gap-2">
              <span className="size-3.5 rounded-full ring-2 ring-ink" />
              {t('dashboard.calendar.legendToday')}
            </li>
            <li className="flex items-center gap-2">
              <span className="size-3.5 rounded-full bg-ink/15" />
              {t('dashboard.calendar.legendPick')}
            </li>
          </ul>
        </SideCard>
      </aside>

      <div className="order-first min-w-0 flex-1 lg:order-none">
        <div
          aria-live="polite"
          className="mb-4 flex min-h-11 items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-2 text-sm"
        >
          {anchor ? (
            <>
              <CalendarPlus className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="flex-1 font-semibold text-ink">
                {t('dashboard.calendar.picking', { date: formats.full.format(utc(anchor)) })}
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setAnchor(null);
                  setHover(null);
                }}
              >
                <X aria-hidden="true" />
                {t('dashboard.calendar.cancelPick')}
              </Button>
            </>
          ) : (
            <>
              <MousePointerClick
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="text-muted-foreground">{t('dashboard.calendar.hint')}</span>
            </>
          )}
        </div>

        <div className="mb-3 flex items-center justify-between sm:hidden">
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            aria-label={t('dashboard.calendar.prevMonth')}
            className="grid size-10 place-items-center rounded-full border border-border bg-surface disabled:opacity-40"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <p className="font-bold text-ink capitalize">
            {formats.month.format(new Date(Date.UTC(year, month, 1)))} {year}
          </p>
          <button
            type="button"
            onClick={() => changeMonth(1)}
            aria-label={t('dashboard.calendar.nextMonth')}
            className="grid size-10 place-items-center rounded-full border border-border bg-surface disabled:opacity-40"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div
          role="group"
          aria-label={t('dashboard.calendar.months', { year })}
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
        >
          {Array.from({ length: 12 }, (_, index) => {
            const name = formats.month.format(new Date(Date.UTC(year, index, 1)));
            return (
              <section
                key={index}
                aria-label={`${name} ${year}`}
                data-leaf=""
                style={{ '--leaf': `leaf-${index}` } as CSSProperties}
                className={cn(
                  'rounded-[22px] border border-border bg-surface p-4',
                  index !== month && 'hidden sm:block',
                )}
              >
                <h3 className="mb-2 px-1 text-[17px] font-extrabold text-ink capitalize">{name}</h3>
                <div className="grid grid-cols-7 text-center" aria-hidden="true">
                  {weekdays.map((weekday, column) => (
                    <span
                      key={weekday}
                      className={cn(
                        'py-1 text-[11px] font-semibold text-muted-foreground',
                        column > 4 && 'text-muted-foreground/60',
                      )}
                    >
                      {weekday}
                    </span>
                  ))}
                </div>
                <div className="grid gap-y-1">
                  {monthGrid(year, index).map((week) => (
                    <div key={week.find(Boolean)} className="grid grid-cols-7">
                      {week.map((day, column) => {
                        if (!day) return <span key={`pad-${column}`} />;
                        const covering = byDay.get(day) ?? [];
                        const main = covering[0];
                        const holiday = holidays.get(day);
                        const selected =
                          selection !== null && day >= selection.first && day <= selection.last;
                        const starts =
                          column === 0 ||
                          (selected ? day === selection?.first : day === main?.first);
                        const ends =
                          column === 6 || (selected ? day === selection?.last : day === main?.last);
                        const label = [
                          formats.full.format(utc(day)),
                          holiday && holidayName([holiday.id]),
                          ...covering.map((entry) => entry.trip.name),
                        ]
                          .filter(Boolean)
                          .join(' · ');
                        return (
                          <div
                            key={day}
                            className={cn(
                              'relative flex h-9 items-center justify-center',
                              selected ? 'bg-ink/15' : main ? main.tone.bar : undefined,
                              (selected || main) && starts && 'rounded-l-full',
                              (selected || main) && ends && 'rounded-r-full',
                            )}
                          >
                            <button
                              type="button"
                              aria-label={label}
                              aria-pressed={selected || undefined}
                              title={label}
                              onClick={() => choose(day)}
                              onMouseEnter={() => anchor && setHover(day)}
                              onFocus={() => anchor && setHover(day)}
                              className={cn(
                                'grid size-8 place-items-center rounded-full text-[13px] font-semibold tabular-nums transition-colors',
                                !main && !selected && 'text-ink hover:bg-surface-muted',
                                !main &&
                                  !selected &&
                                  isWeekend(day) &&
                                  'bg-surface-muted/70 text-muted-foreground',
                                !main &&
                                  !selected &&
                                  holiday &&
                                  'bg-danger-soft text-danger hover:bg-danger-soft',
                                selected && 'text-ink',
                                main && !selected && 'hover:bg-black/10',
                                day === today && 'ring-2 ring-ink',
                              )}
                            >
                              {Number(day.slice(8))}
                            </button>
                            {covering.length > 1 && (
                              <span
                                className="pointer-events-none absolute -top-1 right-0 grid min-w-4 place-items-center rounded-full bg-ink px-1 text-[11px] font-bold text-surface ring-1 ring-surface"
                                aria-hidden="true"
                              >
                                {covering.length}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      <Dialog
        open={Boolean(review)}
        onOpenChange={(open) => {
          if (!open) setReview(null);
        }}
      >
        {review && (
          <DialogContent
            title={t(review.last ? 'dashboard.calendar.overlap' : 'dashboard.calendar.chooseTrip')}
            description={
              review.last
                ? formats.full.formatRange(utc(review.first), utc(review.last))
                : formats.full.format(utc(review.first))
            }
          >
            <ul className="my-4 grid gap-2">
              {overlaps(review.first, review.last ?? review.first).map((trip) => {
                const span = tripSpan(trip);
                return (
                  <li key={trip.id}>
                    <Link
                      className="flex items-center gap-3 rounded-2xl border border-border p-3 hover:border-primary/40 hover:bg-primary-soft/40"
                      to={`/app/trips/${trip.id}`}
                    >
                      <span className="grid min-w-0 flex-1 gap-1">
                        <span className="font-bold break-words text-ink">{trip.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {formats.short.formatRange(utc(span.first), utc(span.last))}
                        </span>
                      </span>
                      <ChevronRight
                        className="size-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
            <Button
              variant="secondary"
              className="w-full py-2 whitespace-normal"
              onClick={() => {
                if (review.last) setPicked({ first: review.first, last: review.last });
                else {
                  setAnchor(review.first);
                  setHover(null);
                }
                setReview(null);
              }}
            >
              <CalendarPlus aria-hidden="true" />
              {t(review.last ? 'dashboard.calendar.continueTrip' : 'dashboard.calendar.startHere')}
            </Button>
          </DialogContent>
        )}
      </Dialog>
      {picked && (
        <CreateTripDialog
          key={`${picked.first}-${picked.last}`}
          defaultOpen
          initialStartDate={picked.first}
          initialEndDate={picked.last}
          onClosed={() => setPicked(null)}
        />
      )}
    </div>
  );
}
