import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Bookmark, Clock3, Plus, X } from 'lucide-react';
import { formatCompactVnd, tripDayCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { daysTravelled, fallbackPhoto, tripCountdown } from '../dashboard-model';
import type { Trip } from '../trips-repository';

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
            <span className="ml-1 grid size-7 place-items-center rounded-full bg-white/20 text-[10px] font-bold">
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
  icon: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[26px] border border-border bg-surface p-6 shadow-[0_1px_3px_rgb(var(--shadow-color)/0.05)]">
      <div className="mb-4 flex min-h-7 items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase [&_svg]:size-3.5">
          {icon}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const iconButton =
  'grid size-7 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground [&_svg]:size-3.5';

/* Upcoming trips, shown as photo strips */

function TripStrips({ trips }: { trips: Trip[] }) {
  const { t } = useTranslation();
  const upcoming = trips.filter(
    (trip) => trip.lifecycle === 'UPCOMING' || trip.lifecycle === 'ONGOING',
  );
  const schedule = (
    upcoming.length ? upcoming : trips.filter((trip) => trip.lifecycle === 'COMPLETED')
  ).slice(0, 4);
  return (
    <Widget
      title={t(upcoming.length ? 'dashboard.agenda' : 'dashboard.recent')}
      icon={<Bookmark />}
    >
      {schedule.length ? (
        <ul className="grid grid-cols-1 gap-2">
          {schedule.map((trip) => {
            const countdown = tripCountdown(trip);
            const badge =
              countdown.kind === 'ongoing'
                ? t('dashboard.dayOf', { day: countdown.day, total: countdown.total })
                : t(`dashboard.countdown.${countdown.kind}`, {
                    count: 'count' in countdown ? countdown.count : 0,
                  });
            return (
              <li key={trip.id}>
                <Link
                  to={`/app/trips/${trip.id}`}
                  aria-label={t('dashboard.openSchedule', { name: trip.name })}
                  className="group relative flex h-[60px] items-center gap-2 overflow-hidden rounded-xl px-3.5 text-white"
                >
                  <img
                    src={`/media/img/${fallbackPhoto(trip)}-640.webp`}
                    alt=""
                    className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 bg-linear-to-r from-primary/90 via-primary/70 to-primary/20"
                  />
                  <span className="relative min-w-0 flex-1 truncate text-[13px] font-bold [text-shadow:0_1px_2px_rgb(0_0_0/0.3)]">
                    {trip.name}
                  </span>
                  <span className="relative shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold backdrop-blur-sm">
                    {badge}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="flex gap-2 text-sm text-muted-foreground">
          <Clock3 className="size-4 shrink-0" aria-hidden="true" />
          {t('dashboard.noSchedule')}
        </p>
      )}
    </Widget>
  );
}

/* Time zones */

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
  return ['Asia/Ho_Chi_Minh', 'Europe/London', 'Asia/Tokyo'];
}

function gmtOffset(zone: string, now: Date) {
  try {
    return (
      new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' })
        .formatToParts(now)
        .find((part) => part.type === 'timeZoneName')?.value ?? ''
    );
  } catch {
    return '';
  }
}

function TimezoneWidget() {
  const { t, i18n } = useTranslation();
  const [zones, setZones] = useState(savedZones);
  const [adding, setAdding] = useState(false);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  const city = (zone: string) =>
    t(`dashboard.cities.${zone}`, {
      defaultValue: zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone,
    });

  function save(next: string[]) {
    setZones(next);
    try {
      localStorage.setItem(zonesKey, JSON.stringify(next));
    } catch {
      return;
    }
  }

  return (
    <Widget
      title={t('dashboard.timezones.title')}
      icon={<Clock3 />}
      action={
        <button
          type="button"
          aria-label={t('dashboard.timezones.add')}
          aria-expanded={adding}
          onClick={() => setAdding((open) => !open)}
          className={iconButton}
        >
          <Plus className={cn('transition-transform', adding && 'rotate-45')} aria-hidden="true" />
        </button>
      }
    >
      <ul className="grid gap-1">
        {zones.map((zone) => (
          <li key={zone} className="group flex items-center gap-3 py-1.5">
            <span
              aria-hidden="true"
              className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-muted text-[11px] font-bold text-muted-foreground"
            >
              {city(zone).charAt(0)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-ink">{city(zone)}</span>
              <span className="text-[11px] text-muted-foreground">{gmtOffset(zone, now)}</span>
            </span>
            <time
              dateTime={now.toISOString()}
              className="text-xl font-bold tracking-[-0.02em] text-ink tabular-nums"
            >
              {now.toLocaleTimeString(i18n.language, {
                timeZone: zone,
                hour: '2-digit',
                minute: '2-digit',
                hourCycle: 'h23',
              })}
            </time>
            <button
              type="button"
              aria-label={t('dashboard.timezones.remove', { city: city(zone) })}
              onClick={() => save(zones.filter((item) => item !== zone))}
              className={cn(
                iconButton,
                'size-6 opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
              )}
            >
              <X aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {adding && (
        <ul className="mt-3 grid max-h-56 gap-0.5 overflow-y-auto rounded-xl bg-surface-muted p-1.5">
          {popularZones
            .filter((zone) => !zones.includes(zone))
            .map((zone) => (
              <li key={zone}>
                <button
                  type="button"
                  onClick={() => {
                    save([...zones, zone]);
                    setAdding(false);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-surface"
                >
                  <span className="font-semibold">{city(zone)}</span>
                  <span className="text-muted-foreground tabular-nums">{gmtOffset(zone, now)}</span>
                </button>
              </li>
            ))}
        </ul>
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
