import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useOutletContext, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  BellOff,
  ChevronRight,
  HandCoins,
  MailQuestion,
  Plane,
  Plus,
  ReceiptText,
  type LucideIcon,
} from 'lucide-react';
import {
  AlertTriangle,
  Backpack,
  BellRing,
  CheckCircle2,
  Clock3,
  CloudSun,
  ListChecks,
  MapPin,
  Route,
  Users,
  Wallet,
} from '@/components/brand/icons';
import { useRepositories } from '@/app/repositories';
import { Avatar } from '@/components/ui/avatar';
import { Badge, Skeleton } from '@/components/ui/card';
import { EmptyScene } from '@/components/brand/empty-scene';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useExpenses, useFund } from '@/features/fund/queries';
import { formatPlanDay } from '@/features/plan/format';
import {
  activityDate,
  buildStops,
  coordinate,
  groupByDay,
  localDate,
  localTime,
  tripDates,
  type Stop,
} from '@/features/plan/itinerary-model';
import { TripMap } from '@/features/plan/components/trip-map';
import type { Plan } from '@/features/plan/plan-repository';
import { usePlan } from '@/features/plan/queries';
import { isLive, routeOf } from '@/features/price-watch/price-watch-model';
import { useWatches } from '@/features/price-watch/queries';
import { useForecasts } from '@/features/weather/queries';
import { ForecastStrip, WeatherCard, WeatherCredit } from '@/features/weather/weather-view';
import {
  formatCompactVnd,
  formatShortDate,
  formatTripRange,
  formatVnd,
  tripDayCount,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import { tripCountdown } from '../dashboard-model';
import { Cover } from '../components/trip-card';
import { TripPreparation } from '../components/trip-preparation';
import { TripWelcome } from '../components/trip-welcome';
import { PendingDestinations } from '../components/pending-destinations';
import { readCreated } from '../create-trip-followups';
import { useTrip, useTripMembers, useTripRecap } from '../queries';
import type { Trip } from '../trips-repository';
import { useTripTodos, type TodoKind } from '../workspace-badges';
import type { WorkspaceContext } from './trip-workspace-page';

/** Activities shown for the day before pointing to the full itinerary. */
const DAY_LIMIT = 5;
/** Members listed on the recap before the rest are summed up. */
const CREW_LIMIT = 4;

const TODO_ICONS: Record<TodoKind, LucideIcon> = {
  contribute: HandCoins,
  confirmTransfers: Wallet,
  approveExpenses: ReceiptText,
  packing: Backpack,
  invitations: MailQuestion,
  conflicts: AlertTriangle,
};

function Panel({
  title,
  icon: Icon,
  action,
  children,
  className,
}: {
  title: string;
  icon: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn('rounded-[22px] border border-border bg-surface p-5', className)}
    >
      <div className="mb-4 flex items-center gap-2">
        <Icon className="size-4 text-primary" aria-hidden="true" />
        <h3 className="flex-1 text-base font-extrabold text-ink">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Everything waiting on you, each line opening the place to deal with it. */
function Todos({ trip, hideWhenEmpty = false }: { trip: Trip; hideWhenEmpty?: boolean }) {
  const { t, i18n } = useTranslation();
  const todos = useTripTodos(trip);
  if (hideWhenEmpty && todos.length === 0) return null;
  return (
    <Panel title={t('overview.todos.title')} icon={CheckCircle2}>
      {todos.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('overview.todos.none')}</p>
      ) : (
        <ul className="grid gap-2">
          {todos.map((todo) => {
            const Icon = TODO_ICONS[todo.kind];
            return (
              <li key={todo.kind}>
                <Link
                  to={`../${todo.to}`}
                  relative="path"
                  className={cn(
                    'flex items-center gap-3 rounded-2xl border border-border px-3.5 py-3 text-sm font-semibold text-ink hover:bg-surface-muted',
                    todo.kind === 'conflicts' && 'border-warning/40 bg-warning-soft/40',
                  )}
                >
                  <Icon
                    className={cn(
                      'size-4 shrink-0',
                      todo.kind === 'conflicts' ? 'text-warning' : 'text-primary',
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    {t(`overview.todos.${todo.kind}`, {
                      count: todo.count,
                      amount: formatVnd(todo.amount ?? 0n, i18n.language),
                    })}
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

/** Today while the trip is under way, else its first day; nothing once it is over. */
function focusDay(dates: string[], timeZone: string, now = new Date()) {
  const today = localDate(now, timeZone);
  if (dates.includes(today)) return { date: today, kind: 'today' as const };
  const first = dates[0];
  return first && today < first ? { date: first, kind: 'first' as const } : null;
}

function DayPanel({ trip, plan }: { trip: Trip; plan: Plan | undefined }) {
  const { t, i18n } = useTranslation();
  const timeZone = trip.timezone;
  const dates = tripDates(trip);
  const focus = focusDay(dates, timeZone);
  const activities =
    focus && plan ? (groupByDay(plan, dates, timeZone).days.get(focus.date) ?? []) : [];
  const places = new Map(plan?.selected_locations.map((place) => [place.id, place]) ?? []);
  const anchor = plan?.day_anchors?.find((item) => item.plan_date === focus?.date);
  const located = plan?.day_anchors
    ? places.get(anchor?.selected_location_id ?? '')
    : (activities
        .map((activity) => places.get(activity.selected_location_id ?? ''))
        .find((place) => place && coordinate(place)) ??
      plan?.selected_locations.find((place) => coordinate(place)));
  const point = located ? coordinate(located) : null;
  const [forecast] = useForecasts(focus ? [{ date: focus.date, point }] : [], timeZone);
  const weather = forecast?.data;

  const title = focus
    ? `${t(`overview.day.${focus.kind}`)} · ${formatPlanDay(focus.date, i18n.language, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })}`
    : t('overview.day.ended');
  const openLink = (
    <Link
      to="../itinerary"
      relative="path"
      className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline"
    >
      {t('overview.day.open')}
      <ChevronRight className="size-4" aria-hidden="true" />
    </Link>
  );

  let body: ReactNode;
  if (!focus)
    body = (
      <>
        <div className="flex items-center gap-4">
          <EmptyScene name="done" size={132} />
          <p className="text-sm text-muted-foreground">{t('overview.day.endedBody')}</p>
        </div>
        {openLink}
      </>
    );
  else if (!plan) body = <Skeleton className="h-24 rounded-2xl" />;
  else if (activities.length === 0)
    body = (
      <EmptyState
        scene="day"
        titleAs="p"
        className="h-full justify-center border-0 p-0"
        title={t('overview.day.empty')}
        body={t('overview.day.emptyBody')}
        action={
          <Link
            to="../itinerary"
            relative="path"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="size-4" aria-hidden="true" />
            {t('overview.day.emptyCta')}
          </Link>
        }
      />
    );
  else
    body = (
      <>
        <ol className="grid gap-1">
          {activities.slice(0, DAY_LIMIT).map((activity) => {
            const place = places.get(activity.selected_location_id ?? '');
            return (
              <li key={activity.id} className="flex items-start gap-3 rounded-xl px-1 py-2 text-sm">
                <span className="w-12 shrink-0 pt-px text-xs font-bold text-muted-foreground tabular-nums">
                  {activity.starts_at
                    ? localTime(activity.starts_at, timeZone)
                    : t('overview.day.anyTime')}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      'block font-semibold text-ink',
                      activity.status === 'COMPLETED' && 'text-muted-foreground line-through',
                    )}
                  >
                    {activity.title}
                  </span>
                  {place && (
                    <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                      <MapPin className="size-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{place.name}</span>
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
        {activities.length > DAY_LIMIT && (
          <p className="mt-1 px-1 text-xs text-muted-foreground">
            {t('overview.day.more', { count: activities.length - DAY_LIMIT })}
          </p>
        )}
        {openLink}
      </>
    );

  return (
    <Panel title={title} icon={Clock3}>
      {weather?.forecast ? (
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_15rem]">
          <div className="min-w-0">{body}</div>
          <WeatherCard result={{ ...weather, forecast: weather.forecast }} place={located?.name} />
        </div>
      ) : (
        body
      )}
    </Panel>
  );
}

/** A small card that sums one section up and opens it. */
function StatusCard({
  to,
  icon: Icon,
  title,
  meta,
  children,
}: {
  to: string;
  icon: LucideIcon;
  title: string;
  /** A short note beside the title, such as a count. */
  meta?: string;
  children: ReactNode;
}) {
  return (
    <Link
      to={`../${to}`}
      relative="path"
      className="group grid gap-2 rounded-[22px] border border-border bg-surface p-4 hover:border-primary/40"
    >
      <span className="flex items-center gap-2 text-sm font-bold text-ink">
        <span className="grid size-8 place-items-center rounded-xl bg-primary-soft text-primary">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <span className="flex-1">{title}</span>
        {meta && <span className="text-xs font-semibold text-muted-foreground">{meta}</span>}
        <ChevronRight
          className="size-4 text-muted-foreground group-hover:text-primary"
          aria-hidden="true"
        />
      </span>
      <span className="grid gap-1 text-sm text-muted-foreground">{children}</span>
    </Link>
  );
}

const strong = 'text-xl font-extrabold tracking-[-0.02em] text-ink tabular-nums';

function FundCard({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation();
  const fund = useFund(trip.id);
  const owed = useTripTodos(trip).find((todo) => todo.kind === 'contribute');
  return (
    <StatusCard to="budget" icon={Wallet} title={t('workspace.tabs.budget')}>
      {fund.isPending ? (
        <Skeleton className="h-10" />
      ) : fund.isError ? (
        t('overview.unavailable')
      ) : !fund.data ? (
        t('overview.fund.none')
      ) : (
        <span className="mt-1 grid gap-3">
          <span className="grid gap-0.5">
            <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {t('overview.fund.balance')}
            </span>
            <span className="text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-ink tabular-nums">
              {formatVnd(fund.data.current_balance, i18n.language)}
            </span>
          </span>
          {owed?.amount ? (
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning">
              <HandCoins className="size-3.5 shrink-0" aria-hidden="true" />
              {t('overview.fund.owe', { amount: formatVnd(owed.amount, i18n.language) })}
            </span>
          ) : (
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
              {t('overview.fund.settled')}
            </span>
          )}
        </span>
      )}
    </StatusCard>
  );
}

function PackingCard({ trip, plan }: { trip: Trip; plan: ReturnType<typeof usePlan> }) {
  const { t } = useTranslation();
  const items = plan.data?.packing_items ?? [];
  const done = items.filter((item) => item.status === 'COMPLETED').length;
  const mine = items.filter(
    (item) => item.assigned_member_id === trip.current_membership.id && item.status !== 'COMPLETED',
  ).length;
  return (
    <StatusCard to="packing" icon={Backpack} title={t('workspace.tabs.packing')}>
      {plan.isPending ? (
        <Skeleton className="h-10" />
      ) : plan.isError ? (
        t('overview.unavailable')
      ) : items.length === 0 ? (
        t('overview.packing.none')
      ) : (
        <span className="mt-1 grid gap-3">
          <span className="grid gap-2">
            <span className="flex items-end justify-between gap-3">
              <span className="grid gap-0.5">
                <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {t('overview.packing.ready')}
                </span>
                <span className="text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-ink tabular-nums">
                  {t('overview.packing.progress', { done, total: items.length })}
                </span>
              </span>
              <span className="pb-1 text-sm font-bold text-primary tabular-nums">
                {Math.round((done / items.length) * 100)}%
              </span>
            </span>
            <span
              role="progressbar"
              aria-label={t('workspace.tabs.packing')}
              aria-valuemin={0}
              aria-valuemax={items.length}
              aria-valuenow={done}
              className="h-1 overflow-hidden rounded-full bg-surface-muted"
            >
              <span
                className="block h-full rounded-full bg-primary transition-[width]"
                style={{ width: `${(done / items.length) * 100}%` }}
              />
            </span>
          </span>
          {mine ? (
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-semibold text-warning">
              <Clock3 className="size-3.5 shrink-0" aria-hidden="true" />
              {t('overview.packing.mine', { count: mine })}
            </span>
          ) : (
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 text-xs font-semibold text-success">
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
              {t('overview.packing.mineDone')}
            </span>
          )}
        </span>
      )}
    </StatusCard>
  );
}

function PlanCard({ trip, plan }: { trip: Trip; plan: ReturnType<typeof usePlan> }) {
  const { t } = useTranslation();
  const dates = tripDates(trip);
  const planned = new Set(
    (plan.data?.activities ?? [])
      .map((activity) => activityDate(activity, trip.timezone))
      .filter((date) => date && dates.includes(date)),
  ).size;
  return (
    <StatusCard to="itinerary" icon={Route} title={t('workspace.tabs.itinerary')}>
      {plan.isPending ? (
        <Skeleton className="h-10" />
      ) : plan.isError ? (
        t('overview.unavailable')
      ) : (
        <span className="mt-1 grid gap-3">
          <span className="grid gap-2">
            <span className="flex items-end justify-between gap-3">
              <span className="grid gap-0.5">
                <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {t('overview.plan.planned')}
                </span>
                <span className="text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-ink tabular-nums">
                  {t('overview.plan.days', { planned, total: dates.length })}
                </span>
              </span>
              <span className="pb-1 text-sm font-bold text-primary tabular-nums">
                {dates.length ? Math.round((planned / dates.length) * 100) : 0}%
              </span>
            </span>
            <span
              role="progressbar"
              aria-label={t('workspace.tabs.itinerary')}
              aria-valuemin={0}
              aria-valuemax={dates.length}
              aria-valuenow={planned}
              className="h-1 overflow-hidden rounded-full bg-surface-muted"
            >
              <span
                className="block h-full rounded-full bg-primary transition-[width]"
                style={{ width: `${dates.length ? (planned / dates.length) * 100 : 0}%` }}
              />
            </span>
          </span>
          <span className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-2.5 py-1 text-xs font-semibold text-foreground">
              <ListChecks className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              {t('overview.plan.activities', { count: plan.data.activities.length })}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-2.5 py-1 text-xs font-semibold text-foreground">
              <MapPin className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
              {t('overview.plan.places', { count: plan.data.selected_locations.length })}
            </span>
          </span>
        </span>
      )}
    </StatusCard>
  );
}

function PricesCard({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation();
  const watches = useWatches(trip.id);
  const all = watches.data?.pages.flatMap((page) => page.items) ?? [];
  const live = all.filter(isLive);
  const alerted = all
    .filter((watch) => watch.last_alert_at && watch.last_alert_price)
    .sort((a, b) => Date.parse(b.last_alert_at ?? '') - Date.parse(a.last_alert_at ?? ''))[0];
  return (
    <StatusCard to="prices" icon={Plane} title={t('workspace.tabs.prices')}>
      {watches.isPending ? (
        <Skeleton className="h-10" />
      ) : watches.isError ? (
        t('overview.unavailable')
      ) : all.length === 0 ? (
        t('overview.prices.none')
      ) : (
        <span className="mt-1 grid gap-3">
          <span className="grid gap-0.5">
            <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {t('overview.prices.watching')}
            </span>
            <span className="text-[28px] leading-tight font-extrabold tracking-[-0.03em] text-ink tabular-nums">
              {t('overview.prices.live', { count: live.length })}
            </span>
          </span>
          {alerted ? (
            <span className="flex items-center gap-3 rounded-2xl bg-primary-soft/60 px-3 py-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface text-primary">
                <BellRing className="size-4" aria-hidden="true" />
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="text-xs text-muted-foreground">{t('overview.prices.alert')}</span>
                <span className="truncate font-bold text-ink">{routeOf(alerted)}</span>
              </span>
              <span className="shrink-0 font-extrabold text-primary tabular-nums">
                {formatVnd(alerted.last_alert_price ?? '0', i18n.language)}
              </span>
            </span>
          ) : (
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-surface-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
              <BellOff className="size-3.5 shrink-0" aria-hidden="true" />
              {t('overview.prices.noAlert')}
            </span>
          )}
        </span>
      )}
    </StatusCard>
  );
}

/** Fare watching is optional in the repository set; without it the card is simply left out. */
function PricesSlot({ trip }: { trip: Trip }) {
  return useRepositories().priceWatch ? <PricesCard trip={trip} /> : null;
}

/** What the group spent: confirmed expenses only, the same ones the fund pays out. */
function useSpending(trip: Trip) {
  const fund = useFund(trip.id);
  const expenses = useExpenses(trip.id, fund.data?.id);
  const confirmed = (expenses.data ?? []).filter((expense) => expense.status === 'CONFIRMED');
  return {
    fund,
    expenses,
    count: confirmed.length,
    total: confirmed.reduce((sum, expense) => sum + BigInt(expense.amount), 0n),
  };
}

/** The finished trip's cover with the few numbers that sum it up laid over it. */
function RecapHero({
  trip,
  title,
  plan,
}: {
  trip: Trip;
  title: string;
  plan: ReturnType<typeof usePlan>;
}) {
  const { t, i18n } = useTranslation();
  const members = useTripMembers(trip.id);
  const spending = useSpending(trip);
  const { data: recap } = useTripRecap(trip, plan.data?.plan_version);
  const stats = [
    {
      label: t('overview.recap.days'),
      value: tripDayCount(trip.start_at, trip.end_at, trip.timezone),
    },
    {
      label: t('overview.recap.places'),
      value: recap?.places.planned ?? plan.data?.selected_locations.length,
    },
    { label: t('overview.recap.members'), value: recap?.members.current ?? members.data?.length },
    {
      label: t('overview.recap.spent'),
      value:
        spending.fund.data === null
          ? '–'
          : spending.expenses.data && formatCompactVnd(spending.total.toString(), i18n.language),
    },
  ];
  return (
    <section
      aria-label={title}
      className="relative isolate flex min-h-60 flex-col justify-end overflow-hidden rounded-[22px] bg-ink text-white"
    >
      <Cover trip={trip} large className="-z-20" />
      <span
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-gradient-to-t from-black/75 via-black/35 to-black/5"
      />
      <div className="grid gap-5 p-5 sm:p-6">
        <div>
          <p className="text-sm font-semibold text-white/80">
            {formatTripRange(trip.start_at, trip.end_at, trip.timezone, i18n.language)}
          </p>
          <h2 className="text-3xl font-extrabold tracking-[-0.03em]">{title}</h2>
          {recap && (
            <p className="mt-1 text-sm font-semibold text-white/90">
              {(['activities', 'places', 'packing'] as const)
                .flatMap((kind) => {
                  const { confirmed, planned } = recap[kind];
                  return confirmed === null
                    ? []
                    : [t(`overview.recap.recorded.${kind}`, { confirmed, planned })];
                })
                .join(' · ')}
            </p>
          )}
        </div>
        <dl
          aria-label={t('overview.recap.stats')}
          className="grid grid-cols-2 gap-2 sm:grid-cols-4"
        >
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl bg-white/15 px-4 py-3 ring-1 ring-white/20 backdrop-blur-md"
            >
              <dt className="text-xs font-semibold text-white/75">{stat.label}</dt>
              <dd className="text-xl font-extrabold tracking-[-0.02em] tabular-nums">
                {stat.value ?? <Skeleton className="mt-1 h-6 w-12 bg-white/25" />}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/** The places the group picked, numbered as on the map; picking one points the map at it. */
function StopList({
  stops,
  dates,
  activeId,
  onSelect,
}: {
  stops: Stop[];
  dates: string[];
  activeId: string | null;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
      {stops.map((stop) => {
        const days = stop.dates
          .map((date) => dates.indexOf(date) + 1)
          .filter((day) => day > 0)
          .map((day) => t('overview.recap.dayLabel', { day }))
          .join(', ');
        const detail = [days, stop.location.address].filter(Boolean).join(' · ');
        const active = stop.location.id === activeId;
        return (
          <li key={stop.location.id}>
            <button
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(stop.location.id)}
              className={cn(
                'flex min-h-16 w-full items-center gap-3 rounded-2xl border border-border px-3.5 py-3 text-left hover:border-primary/40 hover:bg-surface-muted/60',
                active && 'border-primary/60 bg-primary-soft/40',
              )}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-sm font-extrabold text-white tabular-nums">
                {stop.number}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-ink">
                  {stop.location.name}
                </span>
                {detail && (
                  <span className="block truncate text-xs text-muted-foreground">{detail}</span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Where the group went on a map, the places in order, and day by day what it did. */
function JourneyPanel({ trip, plan }: { trip: Trip; plan: ReturnType<typeof usePlan> }) {
  const { t, i18n } = useTranslation();
  const [activeId, setActiveId] = useState<string | null>(null);
  const dates = tripDates(trip);
  const data = plan.data;
  const days = data ? groupByDay(data, dates, trip.timezone).days : null;
  const scheduled = days ? [...days.values()].some((list) => list.length > 0) : false;
  const stops = data ? buildStops(data, trip.timezone) : [];
  const places = new Map(data?.selected_locations.map((place) => [place.id, place]) ?? []);
  const select = (id: string) => setActiveId((current) => (current === id ? null : id));

  return (
    <Panel title={t('overview.recap.journey')} icon={Route}>
      {plan.isPending ? (
        <Skeleton className="h-72 rounded-2xl" />
      ) : plan.isError ? (
        <p className="text-sm text-muted-foreground">{t('overview.unavailable')}</p>
      ) : stops.length === 0 && !scheduled ? (
        <p className="text-sm text-muted-foreground">{t('overview.recap.journeyEmpty')}</p>
      ) : (
        <div className="grid gap-5">
          {stops.some((stop) => stop.coordinate) && (
            <TripMap
              className="h-72 rounded-2xl border border-border sm:h-80"
              stops={stops}
              route={[]}
              showRoute={false}
              activeId={activeId}
              onSelect={select}
            />
          )}
          {stops.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-bold tracking-wide text-muted-foreground uppercase">
                {t('overview.recap.placesTitle')}
              </p>
              <StopList stops={stops} dates={dates} activeId={activeId} onSelect={select} />
            </div>
          )}
          {scheduled && days ? (
            <ol className="grid">
              {dates.map((date, index) => {
                const activities = days.get(date) ?? [];
                return (
                  <li
                    key={date}
                    className="relative grid grid-cols-[1.25rem_minmax(0,1fr)] gap-3 pb-5 last:pb-0"
                  >
                    <span aria-hidden="true" className="relative flex justify-center">
                      <span className="mt-1 size-2.5 rounded-full bg-primary ring-4 ring-primary-soft" />
                      {index < dates.length - 1 && (
                        <span className="absolute top-5 bottom-[-0.25rem] w-px bg-border" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-ink">
                        {t('overview.recap.dayLabel', { day: index + 1 })}
                        <span className="font-semibold text-muted-foreground">
                          {' · '}
                          {formatPlanDay(date, i18n.language, {
                            weekday: 'long',
                            day: 'numeric',
                            month: 'long',
                          })}
                        </span>
                      </p>
                      {activities.length === 0 ? (
                        <p className="mt-1 text-sm text-muted-foreground">
                          {t('overview.recap.dayEmpty')}
                        </p>
                      ) : (
                        <ul className="mt-2 grid gap-1.5">
                          {activities.map((activity) => {
                            const place = places.get(activity.selected_location_id ?? '');
                            return (
                              <li key={activity.id} className="flex items-baseline gap-3 text-sm">
                                <span className="w-12 shrink-0 text-xs font-bold text-muted-foreground tabular-nums">
                                  {activity.starts_at
                                    ? localTime(activity.starts_at, trip.timezone)
                                    : t('overview.day.anyTime')}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="font-semibold text-ink">{activity.title}</span>
                                  {place && (
                                    <span className="text-muted-foreground"> · {place.name}</span>
                                  )}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">{t('overview.recap.journeyEmpty')}</p>
          )}
        </div>
      )}
      <Link
        to="../itinerary"
        relative="path"
        className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline"
      >
        {t('overview.day.open')}
        <ChevronRight className="size-4" aria-hidden="true" />
      </Link>
    </Panel>
  );
}

/**
 * Prefer the saved day anchor when the API supplies one.
 * measured for the days gone by. Left out when the trip has no located place or no day has data.
 */
function WeatherRecap({ trip, plan }: { trip: Trip; plan: ReturnType<typeof usePlan> }) {
  const { t } = useTranslation();
  const dates = tripDates(trip);
  const data = plan.data;
  const days = data ? groupByDay(data, dates, trip.timezone).days : null;
  const places = new Map(data?.selected_locations.map((place) => [place.id, place]) ?? []);
  const fallback = data?.selected_locations.find((place) => coordinate(place));
  const anchors = new Map(
    data?.day_anchors?.map((anchor) => [anchor.plan_date, anchor.selected_location_id]),
  );
  const points = dates.map((date) => {
    if (data?.day_anchors) {
      const location = places.get(anchors.get(date) ?? '');
      return location ? coordinate(location) : null;
    }
    const here = (days?.get(date) ?? [])
      .map((activity) => places.get(activity.selected_location_id ?? ''))
      .find((place) => place && coordinate(place));
    const place = here ?? fallback;
    return place ? coordinate(place) : null;
  });
  const forecasts = useForecasts(
    dates.map((date, index) => ({ date, point: points[index] ?? null })),
    trip.timezone,
  );
  const results = forecasts.map((query) => query.data);
  const settled = forecasts.every((query) => !query.isFetching);
  if (!fallback || (settled && !results.some((result) => result?.forecast))) return null;
  const credits = results.find((result) => result?.credits.length)?.credits ?? [];
  return (
    <Panel title={t('overview.recap.weather')} icon={CloudSun}>
      <ForecastStrip
        wide
        title={t('overview.recap.weather')}
        empty={t('overview.recap.weatherNone')}
        days={dates.map((date, index) => ({
          date,
          result: results[index],
          pending: Boolean(forecasts[index]?.isPending && forecasts[index]?.isFetching),
        }))}
      />
      <WeatherCredit
        credits={credits}
        stale={results.some((result) => result?.stale)}
        className="mt-2"
      />
    </Panel>
  );
}

function SpendingCard({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation();
  const members = useTripMembers(trip.id);
  const { fund, expenses, count, total } = useSpending(trip);
  const people = members.data?.length ?? 0;
  return (
    <StatusCard to="budget" icon={Wallet} title={t('overview.recap.spending')}>
      {fund.isPending || (fund.data && expenses.isPending) ? (
        <Skeleton className="h-16" />
      ) : fund.isError || expenses.isError ? (
        t('overview.unavailable')
      ) : !fund.data ? (
        t('overview.recap.noFund')
      ) : (
        <>
          <span>{t('overview.recap.total')}</span>
          <span className={strong}>{formatVnd(total, i18n.language)}</span>
          <span>{t('overview.recap.expenses', { count })}</span>
          <span className="mt-2 grid gap-1 border-t border-border pt-3">
            {people > 1 && (
              <span className="flex justify-between gap-3">
                {t('overview.recap.perPerson')}
                <span className="font-bold text-ink tabular-nums">
                  {formatVnd(total / BigInt(people), i18n.language)}
                </span>
              </span>
            )}
            <span className="flex justify-between gap-3">
              {t('overview.recap.remaining')}
              <span className="font-bold text-ink tabular-nums">
                {formatVnd(fund.data.current_balance, i18n.language)}
              </span>
            </span>
          </span>
        </>
      )}
    </StatusCard>
  );
}

/** Who came along: each member with what they held on the trip, the owner first. */
function CrewCard({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation();
  const members = useTripMembers(trip.id);
  const fund = useFund(trip.id);
  const crew = [...(members.data ?? [])].sort(
    (a, b) => Number(b.role === 'OWNER') - Number(a.role === 'OWNER'),
  );
  const shown = crew.slice(0, CREW_LIMIT);
  return (
    <StatusCard
      to="crew"
      icon={Users}
      title={t('overview.recap.crew')}
      meta={crew.length > 0 ? t('workspace.members', { count: crew.length }) : undefined}
    >
      {members.isPending ? (
        <Skeleton className="h-14" />
      ) : crew.length === 0 ? (
        t('overview.recap.crewEmpty')
      ) : (
        <span className="grid gap-1">
          {shown.map((member) => {
            const name = member.display_name ?? '?';
            const you = member.id === trip.current_membership.id;
            const badges = [
              member.role === 'OWNER' && t('crew.badges.owner'),
              fund.data?.holder_user_id === member.user_id && t('crew.badges.holder'),
            ].filter((badge): badge is string => Boolean(badge));
            return (
              <span
                key={member.id}
                className="flex items-center gap-3 rounded-2xl bg-surface-muted/60 px-3 py-2.5"
              >
                <Avatar name={name} size="md" className="ring-0" />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="truncate font-bold text-ink">
                    {name}
                    {you && (
                      <span className="font-semibold text-muted-foreground">
                        {' '}
                        ({t('crew.badges.you')})
                      </span>
                    )}
                  </span>
                  <span className="truncate text-xs">
                    {t('crew.joined', {
                      date: formatShortDate(member.joined_at, trip.timezone, i18n.language),
                    })}
                  </span>
                </span>
                {badges.length > 0 && (
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    {badges.map((badge) => (
                      <Badge key={badge} tone="primary" className="px-2 text-[11px]">
                        {badge}
                      </Badge>
                    ))}
                  </span>
                )}
              </span>
            );
          })}
          {crew.length > CREW_LIMIT && (
            <span className="flex items-center gap-2 px-1 pt-1 text-xs font-semibold">
              <span className="flex -space-x-2" aria-hidden="true">
                {crew.slice(CREW_LIMIT, CREW_LIMIT + 4).map((member) => (
                  <Avatar
                    key={member.id}
                    name={member.display_name ?? '?'}
                    size="sm"
                    className="size-6 text-[9px]"
                  />
                ))}
              </span>
              {t('overview.recap.crewMore', { count: crew.length - CREW_LIMIT })}
            </span>
          )}
        </span>
      )}
    </StatusCard>
  );
}

/** A finished trip looks back: what the group did, spent and who came, not what to prepare. */
function TripRecap({
  trip,
  title,
  plan,
}: {
  trip: Trip;
  title: string;
  plan: ReturnType<typeof usePlan>;
}) {
  return (
    <>
      <RecapHero trip={trip} title={title} plan={plan} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid gap-5">
          <Todos trip={trip} hideWhenEmpty />
          <WeatherRecap trip={trip} plan={plan} />
          <JourneyPanel key={trip.id} trip={trip} plan={plan} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <SpendingCard trip={trip} />
          <CrewCard trip={trip} />
        </div>
      </div>
    </>
  );
}

/**
 * The trip at a glance: how far away it is, what waits on you, the day ahead and a short summary
 * of each section. It adds nothing of its own: every figure is read from the section it links to.
 */
export function OverviewPage() {
  const { t, i18n } = useTranslation();
  const { tripId = '' } = useParams();
  const trip = useTrip(tripId);
  const plan = usePlan(tripId);
  const location = useLocation();
  const navigate = useNavigate();
  const workspace = useOutletContext<WorkspaceContext | undefined>();
  // Set by the create dialog on this history entry; dismissing clears it for good.

  if (trip.isError)
    return (
      <div className="p-6">
        <ErrorState error={trip.error} onRetry={() => void trip.refetch()} />
      </div>
    );
  if (trip.isPending)
    return (
      <div role="status" aria-label={t('common.loading')} className="grid gap-4 p-6">
        <Skeleton className="h-24 rounded-[22px]" />
        <Skeleton className="h-48 rounded-[22px]" />
      </div>
    );

  const current = trip.data;
  const created = readCreated(location.state, current);
  const countdown = tripCountdown(current);
  const title =
    countdown.kind === 'ongoing'
      ? t('dashboard.dayOf', { day: countdown.day, total: countdown.total })
      : t(`dashboard.countdown.${countdown.kind}`, {
          count: 'count' in countdown ? countdown.count : 0,
        });
  if (countdown.kind === 'done' || countdown.kind === 'archived')
    return (
      <div className="h-full overflow-y-auto">
        <div className="mx-auto grid max-w-[1440px] gap-5 p-4 sm:p-6">
          <PendingDestinations
            key={`${current.id}/${current.current_membership.user_id}`}
            trip={current}
            initial={created?.pendingDestinations}
          />
          <TripRecap trip={current} title={title} plan={plan} />
        </div>
      </div>
    );
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1440px] gap-5 p-4 sm:p-6">
        {created ? (
          <TripWelcome
            trip={current}
            created={created}
            onSettings={workspace?.openSettings}
            onDismiss={() => void navigate('.', { replace: true, state: null })}
          />
        ) : (
          <PendingDestinations
            key={`${current.id}/${current.current_membership.user_id}`}
            trip={current}
          />
        )}
        <div className="flex flex-wrap items-end gap-x-4 gap-y-1 rounded-[22px] bg-primary-soft/60 px-5 py-4">
          <h2 className="text-2xl font-extrabold tracking-[-0.03em] text-ink">{title}</h2>
          <p className="pb-0.5 text-sm text-muted-foreground">
            {formatTripRange(current.start_at, current.end_at, current.timezone, i18n.language)}
          </p>
        </div>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="grid gap-5">
            <Todos trip={current} />
            <DayPanel trip={current} plan={plan.data} />
            {countdown.kind !== 'ongoing' && !plan.isError && (
              <TripPreparation trip={current} plan={plan.data} loading={plan.isPending} />
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <PlanCard trip={current} plan={plan} />
            <FundCard trip={current} />
            <PackingCard trip={current} plan={plan} />
            <PricesSlot trip={current} />
          </div>
        </div>
      </div>
    </div>
  );
}
