import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Plus, X } from 'lucide-react';
import { BrandIcon, type BrandIconName } from '@/components/brand/brand-icon';
import { Button } from '@/components/ui/button';
import { formatCompactVnd, formatTripRange, tripDayCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { daysTravelled, fallbackPhoto, tripCountdown } from '../dashboard-model';
import type { Trip } from '../trips-repository';
import { CreateTripDialog } from './create-trip-dialog';
import { Cover, LiveDot } from './trip-card';

/* ---------- stats row under the spotlight ---------- */

function Sparkline({ values, label }: { values: number[]; label: string }) {
  const width = 88;
  const height = 30;
  const max = Math.max(1, ...values);
  const line = values
    .map((value, index) => {
      const x = (index / Math.max(1, values.length - 1)) * width;
      const y = height - 2 - (value / max) * (height - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${width} ${height}`}
      className="h-[30px] w-[88px] overflow-visible text-primary"
    >
      <polygon points={`0,${height} ${line} ${width},${height}`} className="fill-primary/10" />
      <polyline
        points={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Ring({ share, label }: { share: number; label: string }) {
  const radius = 13;
  const length = 2 * Math.PI * radius;
  return (
    <svg role="img" aria-label={label} viewBox="0 0 32 32" className="size-9 -rotate-90">
      <circle
        cx="16"
        cy="16"
        r={radius}
        fill="none"
        strokeWidth={3}
        className="stroke-surface-sunken"
      />
      <circle
        cx="16"
        cy="16"
        r={radius}
        fill="none"
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray={`${share * length} ${length}`}
        className="stroke-primary"
      />
    </svg>
  );
}

function StatCard({
  title,
  value,
  unit,
  note,
  chart,
}: {
  title: string;
  value: ReactNode;
  unit?: string;
  note: string;
  chart: ReactNode;
}) {
  return (
    <div className="relative flex min-h-[170px] flex-col rounded-[22px] border border-border bg-surface p-5 shadow-[0_1px_3px_rgb(var(--shadow-color)/0.05)] transition-shadow hover:shadow-card">
      <dt className="text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
        {title}
      </dt>
      <dd className="mt-4 flex items-baseline gap-1.5">
        <span className="text-[40px] leading-none font-extrabold tracking-[-0.035em] text-ink tabular-nums">
          {value}
        </span>
        {unit && <span className="text-base font-semibold text-muted-foreground">{unit}</span>}
      </dd>
      <dd className="mt-2 text-xs text-muted-foreground">{note}</dd>
      <dd className="mt-auto flex justify-end pt-3">{chart}</dd>
    </div>
  );
}

function lastMonths(count: number, now = new Date()) {
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (count - 1 - index), 1);
    return `${date.getFullYear()}-${date.getMonth()}`;
  });
}

export function DashboardStats({ trips }: { trips: Trip[] }) {
  const { t, i18n } = useTranslation();
  const active = trips.filter((trip) => trip.lifecycle !== 'ARCHIVED');
  const ahead = active.filter(
    (trip) => trip.lifecycle === 'UPCOMING' || trip.lifecycle === 'ONGOING',
  );
  const completed = active.filter((trip) => trip.lifecycle === 'COMPLETED').length;

  const months = lastMonths(6);
  const perMonth = months.map(
    (key) =>
      active.filter((trip) => {
        const start = new Date(trip.start_at);
        return `${start.getFullYear()}-${start.getMonth()}` === key;
      }).length,
  );

  const travelled = [...active]
    .sort((first, second) => Date.parse(first.start_at) - Date.parse(second.start_at))
    .map((trip) => daysTravelled(trip))
    .filter((days) => days > 0);
  const totalTravelled = travelled.reduce((sum, days) => sum + days, 0);
  const cumulative = [0, ...travelled].map((_, index, all) =>
    all.slice(0, index + 1).reduce((sum, days) => sum + days, 0),
  );

  const budgeted = active.filter((trip) => trip.budget_amount);
  const budget = budgeted.reduce((sum, trip) => sum + Number(trip.budget_amount), 0);
  const budgetDays = budgeted.reduce(
    (sum, trip) => sum + tripDayCount(trip.start_at, trip.end_at, trip.timezone),
    0,
  );
  const share = active.length ? budgeted.length / active.length : 0;

  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1.45fr_1fr_1fr_1fr]">
      <div className="relative flex min-h-[170px] flex-col overflow-hidden rounded-[22px] bg-linear-to-br from-primary to-primary-hover p-5 text-primary-foreground shadow-[0_10px_30px_rgb(var(--shadow-color)/0.16)] sm:col-span-2 lg:col-span-1">
        <span
          aria-hidden="true"
          className="absolute -top-16 -right-10 size-48 rounded-full bg-white/10 blur-2xl"
        />
        <dt className="text-[11px] font-semibold tracking-[0.12em] uppercase opacity-80">
          {t('dashboard.stats.aheadTitle')}
        </dt>
        <dd className="mt-4 flex items-baseline gap-2">
          <span className="text-[52px] leading-none font-extrabold tracking-[-0.04em] tabular-nums">
            {ahead.length}
          </span>
          <span className="text-base font-semibold opacity-75">
            {t('dashboard.stats.aheadOf', { count: active.length })}
          </span>
        </dd>
        <dd className="mt-auto flex items-center pt-4">
          <span className="flex -space-x-1.5">
            {ahead.slice(0, 5).map((trip) => (
              <img
                key={trip.id}
                src={`/media/img/${fallbackPhoto(trip)}-640.webp`}
                alt=""
                title={trip.name}
                className="size-7 rounded-full object-cover ring-2 ring-primary-hover"
              />
            ))}
          </span>
          {ahead.length > 5 && (
            <span className="ml-1 grid size-7 place-items-center rounded-full bg-white/20 text-[11px] font-bold">
              +{ahead.length - 5}
            </span>
          )}
          {ahead.length === 0 && (
            <span className="text-xs opacity-80">{t('dashboard.stats.aheadNone')}</span>
          )}
        </dd>
      </div>

      <StatCard
        title={t('dashboard.stats.tripsTitle')}
        value={active.length}
        note={t('dashboard.stats.tripsNote', { count: completed })}
        chart={<Sparkline values={perMonth} label={t('dashboard.stats.tripsChart')} />}
      />
      <StatCard
        title={t('dashboard.stats.daysTitle')}
        value={totalTravelled}
        unit={t('dashboard.unitDays').toLocaleLowerCase(i18n.language)}
        note={t('dashboard.stats.daysNote')}
        chart={<Sparkline values={cumulative} label={t('dashboard.stats.daysChart')} />}
      />
      <StatCard
        title={t('dashboard.stats.budgetTitle')}
        value={budget ? formatCompactVnd(String(budget), i18n.language) : '—'}
        note={
          budget && budgetDays
            ? t('dashboard.stats.budgetNote', {
                amount: formatCompactVnd(String(Math.round(budget / budgetDays)), i18n.language),
              })
            : t('dashboard.stats.budgetNone')
        }
        chart={
          <Ring
            share={share}
            label={t('dashboard.stats.budgetShare', { percent: Math.round(share * 100) })}
          />
        }
      />
    </dl>
  );
}

/* ---------- sidebar ---------- */

function Widget({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon: BrandIconName;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[26px] border border-border bg-surface p-5 shadow-[0_1px_3px_rgb(var(--shadow-color)/0.05)]">
      <div className="mb-4 flex min-h-8 items-center gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-surface-muted">
          <BrandIcon name={icon} className="size-5" />
        </span>
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-extrabold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const iconButton =
  'grid size-7 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground [&_svg]:size-3.5';

function Chip({
  children,
  tone,
  live = false,
}: {
  children: ReactNode;
  tone: 'live' | 'sun' | 'muted';
  live?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap',
        tone === 'live' && 'bg-white/92 text-[#2E6B12]',
        tone === 'sun' && 'bg-sun-soft text-sun-soft-foreground',
        tone === 'muted' && 'bg-surface-muted text-muted-foreground',
      )}
    >
      {live && <LiveDot className="[&_span]:bg-success" />}
      {children}
    </span>
  );
}

/* Upcoming trips: the next (or current) one as a photo card, then up to three as calendar leaves */

function useCountdownText() {
  const { t } = useTranslation();
  return (trip: Trip) => {
    const countdown = tripCountdown(trip);
    if (countdown.kind === 'ongoing')
      return t('dashboard.dayOf', { day: countdown.day, total: countdown.total });
    return t(`dashboard.countdown.${countdown.kind}`, {
      count: 'count' in countdown ? countdown.count : 0,
    });
  };
}

function AgendaHero({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation();
  const countdownText = useCountdownText();
  const countdown = tripCountdown(trip);
  const ongoing = countdown.kind === 'ongoing';
  const soon = countdown.kind === 'today' || countdown.kind === 'tomorrow';
  const range = formatTripRange(trip.start_at, trip.end_at, trip.timezone, i18n.language);
  return (
    <Link
      to={`/app/trips/${trip.id}`}
      aria-label={t('dashboard.openSchedule', { name: trip.name })}
      className="group relative block h-[150px] overflow-hidden rounded-[20px] text-white"
    >
      <Cover trip={trip} className="transition-transform duration-500 group-hover:scale-105" />
      <span
        aria-hidden="true"
        className="absolute inset-0 bg-linear-to-b from-black/25 via-transparent via-35% to-[rgb(4_40_40/0.85)]"
      />
      <span className="absolute top-3 left-3.5">
        {ongoing ? (
          <Chip tone="live" live>
            {t('dashboard.countdown.ongoing')} · {countdownText(trip)}
          </Chip>
        ) : (
          <Chip tone={soon ? 'sun' : 'muted'}>{countdownText(trip)}</Chip>
        )}
      </span>
      <span className="absolute inset-x-4 bottom-3.5 flex flex-col gap-2">
        <span className="block">
          <span className="block truncate text-lg font-extrabold tracking-[-0.01em] [text-shadow:0_1px_10px_rgb(0_0_0/0.3)]">
            {trip.name}
          </span>
          <span className="block truncate text-xs text-white/85">
            {trip.description ? `${range} · ${trip.description}` : range}
          </span>
        </span>
        {ongoing && (
          <span aria-hidden="true" className="flex gap-1">
            {Array.from({ length: Math.min(countdown.total, 14) }, (_, index) => (
              <span
                key={index}
                className={cn(
                  'h-1 flex-1 rounded-full',
                  index <
                    Math.round((countdown.day / countdown.total) * Math.min(countdown.total, 14))
                    ? 'bg-white'
                    : 'bg-white/35',
                )}
              />
            ))}
          </span>
        )}
      </span>
    </Link>
  );
}

function AgendaRow({ trip, last }: { trip: Trip; last: boolean }) {
  const { t, i18n } = useTranslation();
  const countdownText = useCountdownText();
  const countdown = tripCountdown(trip);
  const start = new Date(trip.start_at);
  // A short, fixed-width leaf label: "THG 12" in Vietnamese, "DEC" otherwise.
  const month = i18n.language.startsWith('vi')
    ? `THG ${new Intl.DateTimeFormat('en-US', { month: 'numeric', timeZone: trip.timezone }).format(start)}`
    : new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: trip.timezone })
        .format(start)
        .toUpperCase();
  const day = new Intl.DateTimeFormat(i18n.language, {
    day: '2-digit',
    timeZone: trip.timezone,
  }).format(start);
  const days = tripDayCount(trip.start_at, trip.end_at, trip.timezone);
  return (
    <li className="relative">
      {!last && (
        <span
          aria-hidden="true"
          className="absolute top-[58px] -bottom-3.5 left-[25px] border-l-2 border-dashed border-border"
        />
      )}
      <Link
        to={`/app/trips/${trip.id}`}
        aria-label={t('dashboard.openSchedule', { name: trip.name })}
        className="group flex items-center gap-3 rounded-2xl"
      >
        <span
          aria-hidden="true"
          className="relative z-[1] w-[52px] shrink-0 overflow-hidden rounded-[14px] border border-border bg-surface text-center"
        >
          <span className="block bg-[#1BA6A8] py-0.5 text-[11px] font-extrabold text-white">
            {month}
          </span>
          <span className="block pt-0.5 pb-1 text-xl font-extrabold text-ink tabular-nums">
            {day}
          </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-bold text-ink group-hover:text-primary">
            {trip.name}
          </span>
          <span className="truncate text-xs text-muted-foreground">
            {t('dashboard.agendaDays', { count: days })}
            {trip.description ? ` · ${trip.description}` : ''}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1.5">
          <Chip
            tone={countdown.kind === 'tomorrow' || countdown.kind === 'today' ? 'sun' : 'muted'}
          >
            {countdownText(trip)}
          </Chip>
          <img
            src={`/media/img/${fallbackPhoto(trip)}-640.webp`}
            alt=""
            loading="lazy"
            className="h-[30px] w-11 rounded-lg object-cover"
          />
        </span>
      </Link>
    </li>
  );
}

function TripStrips({ trips }: { trips: Trip[] }) {
  const { t } = useTranslation();
  const byStart = (a: Trip, b: Trip) => a.start_at.localeCompare(b.start_at);
  const upcoming = trips
    .filter((trip) => trip.lifecycle === 'UPCOMING' || trip.lifecycle === 'ONGOING')
    .sort(
      (a, b) =>
        Number(b.lifecycle === 'ONGOING') - Number(a.lifecycle === 'ONGOING') || byStart(a, b),
    );
  const recent = trips.filter((trip) => trip.lifecycle === 'COMPLETED').slice(0, 3);
  const [next, ...later] = upcoming;
  const rows = next ? later.slice(0, 3) : recent;
  return (
    <Widget
      title={t(next || !recent.length ? 'dashboard.agenda' : 'dashboard.recent')}
      icon="plan"
      action={
        <Link
          to="/app/calendar"
          className="shrink-0 rounded-lg px-1 text-xs font-bold text-primary hover:underline"
        >
          {t('dashboard.agendaAll')}
        </Link>
      }
    >
      {next && <AgendaHero trip={next} />}
      {rows.length > 0 && (
        <ul className={cn('flex flex-col gap-3.5', next && 'mt-4')}>
          {rows.map((trip, index) => (
            <AgendaRow key={trip.id} trip={trip} last={index === rows.length - 1} />
          ))}
        </ul>
      )}
      {!next && !rows.length && (
        <div className="flex flex-col items-center gap-2.5 px-2 pt-3 pb-1 text-center">
          <span className="grid size-[76px] place-items-center rounded-full bg-primary-soft">
            <BrandIcon name="trips" className="size-10" />
          </span>
          <p className="mt-1.5 text-[15px] font-extrabold text-ink">
            {t('dashboard.noScheduleTitle')}
          </p>
          <p className="max-w-64 text-[13px] text-muted-foreground">{t('dashboard.noSchedule')}</p>
          <CreateTripDialog
            trigger={
              <Button size="sm" className="mt-1.5">
                <Plus aria-hidden="true" />
                {t('dashboard.noScheduleAction')}
              </Button>
            }
          />
        </div>
      )}
    </Widget>
  );
}

/* Time zones: yours pinned on top, then each city with how far ahead or behind it is */

const popularZones = [
  'Asia/Ho_Chi_Minh',
  'Asia/Bangkok',
  'Asia/Singapore',
  'Asia/Hong_Kong',
  'Asia/Shanghai',
  'Asia/Taipei',
  'Asia/Seoul',
  'Asia/Tokyo',
  'Asia/Dubai',
  'Australia/Sydney',
  'Europe/London',
  'Europe/Paris',
  'America/New_York',
  'America/Los_Angeles',
];
const zonesKey = 'wolfari.dashboard.zones';

function savedZones(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(zonesKey) ?? 'null');
    if (Array.isArray(saved) && saved.every((zone) => typeof zone === 'string')) return saved;
  } catch {
    // Unreadable storage falls back to the defaults.
  }
  return ['Europe/London', 'Asia/Tokyo', 'America/New_York'];
}

/** Old names some browsers still report, mapped to the ones the city list uses. */
const zoneAliases: Record<string, string> = {
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Rangoon': 'Asia/Yangon',
};

function homeZone() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh';
    return zoneAliases[zone] ?? zone;
  } catch {
    return 'Asia/Ho_Chi_Minh';
  }
}

function gmtOffset(zone: string, now: Date) {
  try {
    return (
      new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' })
        .formatToParts(now)
        .find((part) => part.type === 'timeZoneName')?.value ?? ''
    ).replace('-', '−');
  } catch {
    return '';
  }
}

/** Wall clock in a zone: its calendar day key, the hour as a fraction, and minutes from UTC. */
function wallClock(zone: string, now: Date) {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
        .formatToParts(now)
        .map((part) => [part.type, part.value]),
    );
    const [year, month, day, hour, minute] = ['year', 'month', 'day', 'hour', 'minute'].map((key) =>
      Number(parts[key]),
    ) as [number, number, number, number, number];
    const asUtc = Date.UTC(year, month - 1, day, hour, minute);
    const offset = Math.round((asUtc - Math.floor(now.getTime() / 60_000) * 60_000) / 60_000);
    return { dayKey: year * 10_000 + month * 100 + day, hour: hour + minute / 60, offset };
  } catch {
    return { dayKey: 0, hour: now.getHours(), offset: 0 };
  }
}

/** Night, dawn, day, dusk, night across 24 hours, with a dot at the current hour. */
function DayRuler({ hour }: { hour: number }) {
  return (
    <span
      aria-hidden="true"
      className="relative mt-2.5 block h-1 rounded-full bg-[linear-gradient(90deg,#2B3F6B_0%,#2B3F6B_20%,#F28A21_27%,#F7D774_35%,#9FE3F5_50%,#F7D774_66%,#F28A21_74%,#2B3F6B_80%,#2B3F6B_100%)] opacity-85"
    >
      <span
        className="absolute -top-[3px] size-2.5 -translate-x-1/2 rounded-full border-[2.5px] border-ink bg-surface"
        style={{ left: `${(hour / 24) * 100}%` }}
      />
    </span>
  );
}

function Sky({ hour, className }: { hour: number; className?: string }) {
  const { t } = useTranslation();
  const day = hour >= 6 && hour < 18;
  return (
    <span
      role="img"
      aria-label={t(day ? 'dashboard.timezones.day' : 'dashboard.timezones.night')}
      className={cn(
        'grid size-[34px] shrink-0 place-items-center rounded-xl',
        day
          ? 'bg-[linear-gradient(160deg,#BDEBF7,#FEF3D9)]'
          : 'bg-[linear-gradient(160deg,#1E2C4F,#3B4F80)]',
        className,
      )}
    >
      <BrandIcon name={day ? 'weather' : 'moon'} className="size-[22px]" />
    </span>
  );
}

function TimezoneWidget() {
  const { t, i18n } = useTranslation();
  const [home] = useState(homeZone);
  const [zones, setZones] = useState(savedZones);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  // Opening the picker puts the cursor in its search box.
  useEffect(() => {
    if (adding) search.current?.focus();
  }, [adding]);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const city = (zone: string) =>
    t(`dashboard.cities.${zone}`, {
      defaultValue: zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone,
    });
  const time = (zone: string) =>
    now.toLocaleTimeString(i18n.language, {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
  const mine = wallClock(home, now);
  const relative = (zone: string) => {
    const clock = wallClock(zone, now);
    const hours = Math.round(((clock.offset - mine.offset) / 60) * 2) / 2;
    const gap =
      hours === 0
        ? t('dashboard.timezones.same')
        : t(hours > 0 ? 'dashboard.timezones.ahead' : 'dashboard.timezones.behind', {
            count: Math.abs(hours),
          });
    return { clock, text: `${gmtOffset(zone, now)} · ${gap}` };
  };

  function save(next: string[]) {
    setZones(next);
    try {
      localStorage.setItem(zonesKey, JSON.stringify(next));
    } catch {
      return;
    }
  }

  const listed = zones.filter((zone) => zone !== home);
  const needle = query.trim().toLocaleLowerCase(i18n.language);
  const suggestions = popularZones.filter(
    (zone) =>
      zone !== home &&
      !listed.includes(zone) &&
      (!needle || city(zone).toLocaleLowerCase(i18n.language).includes(needle)),
  );

  return (
    <Widget
      title={t(adding ? 'dashboard.timezones.add' : 'dashboard.timezones.title')}
      icon="clock"
      action={
        <button
          type="button"
          aria-expanded={adding}
          onClick={() => {
            setAdding((open) => !open);
            setQuery('');
          }}
          className="inline-flex h-[30px] shrink-0 items-center gap-1 rounded-full border border-border bg-surface px-3 text-xs font-bold text-ink transition-colors hover:bg-surface-muted"
        >
          {adding ? (
            t('common.close')
          ) : (
            <>
              <Plus className="size-3.5" aria-hidden="true" />
              {t('dashboard.timezones.addShort')}
            </>
          )}
        </button>
      }
    >
      {adding ? (
        <div>
          <label className="flex h-[42px] items-center gap-2 rounded-[14px] border-2 border-input bg-surface px-3.5 focus-within:border-[#2CCFD3]">
            <BrandIcon name="search" className="size-[18px]" />
            <input
              ref={search}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('dashboard.timezones.search')}
              aria-label={t('dashboard.timezones.search')}
              className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted-foreground"
            />
          </label>
          <ul className="mt-2.5 grid max-h-72 gap-0.5 overflow-y-auto rounded-2xl bg-surface-muted p-1.5">
            {suggestions.map((zone) => {
              const { clock, text } = relative(zone);
              return (
                <li key={zone}>
                  <button
                    type="button"
                    onClick={() => {
                      save([...listed, zone]);
                      setAdding(false);
                    }}
                    className="group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-surface"
                  >
                    <Sky hour={clock.hour} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-bold text-ink">
                        {city(zone)}
                      </span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {text}
                      </span>
                    </span>
                    <span className="text-sm font-extrabold text-ink tabular-nums">
                      {time(zone)}
                    </span>
                    <span
                      aria-hidden="true"
                      className="grid size-6 place-items-center rounded-lg bg-primary-soft text-primary group-hover:bg-primary group-hover:text-primary-foreground"
                    >
                      <Plus className="size-3.5" />
                    </span>
                  </button>
                </li>
              );
            })}
            {suggestions.length === 0 && (
              <li className="px-2.5 py-3 text-center text-xs text-muted-foreground">
                {t('dashboard.timezones.noMatch')}
              </li>
            )}
          </ul>
        </div>
      ) : (
        <>
          <div className="rounded-[20px] bg-primary-soft/70 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-extrabold tracking-[0.08em] text-primary uppercase">
                  {t('dashboard.timezones.yours')}
                </p>
                <p className="mt-1 truncate text-[15px] font-bold text-ink">{city(home)}</p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {now.toLocaleDateString(i18n.language, {
                    timeZone: home,
                    weekday: 'long',
                    day: 'numeric',
                    month: 'short',
                  })}{' '}
                  · {gmtOffset(home, now)}
                </p>
              </div>
              <time
                dateTime={now.toISOString()}
                className="text-[38px] leading-none font-extrabold tracking-[-0.03em] text-ink tabular-nums"
              >
                {time(home)}
              </time>
            </div>
            <DayRuler hour={mine.hour} />
          </div>
          <ul>
            {listed.map((zone) => {
              const { clock, text } = relative(zone);
              const shift = Math.sign(clock.dayKey - mine.dayKey);
              return (
                <li key={zone} className="group border-t border-border py-3 first:border-t-0">
                  <div className="flex items-center gap-3">
                    <Sky hour={clock.hour} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink">
                        {city(zone)}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{text}</span>
                    </span>
                    <button
                      type="button"
                      aria-label={t('dashboard.timezones.remove', { city: city(zone) })}
                      onClick={() => save(listed.filter((item) => item !== zone))}
                      className={cn(
                        iconButton,
                        // Without a mouse to hover the row there is nothing to reveal it, so it stays.
                        "relative before:absolute before:-inset-2 before:content-[''] focus-visible:opacity-100 pointer-coarse:[&_svg]:size-4 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100",
                      )}
                    >
                      <X aria-hidden="true" />
                    </button>
                    {shift !== 0 && (
                      <span className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[11px] font-extrabold text-muted-foreground">
                        {t(
                          shift > 0
                            ? 'dashboard.timezones.tomorrow'
                            : 'dashboard.timezones.yesterday',
                        )}
                      </span>
                    )}
                    <time
                      dateTime={now.toISOString()}
                      className="text-[22px] font-extrabold tracking-[-0.02em] text-ink tabular-nums"
                    >
                      {time(zone)}
                    </time>
                  </div>
                  <DayRuler hour={clock.hour} />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Widget>
  );
}

export function DashboardWidgets({ trips, className }: { trips: Trip[]; className?: string }) {
  return (
    <aside
      className={cn(
        'grid grid-cols-1 content-start gap-4 sm:grid-cols-2 lg:grid-cols-1',
        className,
      )}
    >
      <TripStrips trips={trips} />
      <TimezoneWidget />
    </aside>
  );
}
