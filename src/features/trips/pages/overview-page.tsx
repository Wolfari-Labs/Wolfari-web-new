import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate, useOutletContext, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  CalendarPlus,
  Backpack,
  CheckCircle2,
  ChevronRight,
  Clock3,
  HandCoins,
  MailQuestion,
  MapPin,
  Plane,
  Plus,
  ReceiptText,
  Route,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useRepositories } from '@/app/repositories';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { useFund } from '@/features/fund/queries';
import { formatPlanDay } from '@/features/plan/format';
import {
  activityDate,
  coordinate,
  groupByDay,
  localDate,
  localTime,
  tripDates,
} from '@/features/plan/itinerary-model';
import type { Plan } from '@/features/plan/plan-repository';
import { usePlan } from '@/features/plan/queries';
import { isLive, routeOf } from '@/features/price-watch/price-watch-model';
import { useWatches } from '@/features/price-watch/queries';
import { useForecasts } from '@/features/weather/queries';
import { WeatherCard } from '@/features/weather/weather-view';
import { formatTripRange, formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { tripCountdown } from '../dashboard-model';
import { TripWelcome } from '../components/trip-welcome';
import { readCreated } from '../create-trip-followups';
import { useTrip } from '../queries';
import type { Trip } from '../trips-repository';
import { useTripTodos, type TodoKind } from '../workspace-badges';
import type { WorkspaceContext } from './trip-workspace-page';

/** Activities shown for the day before pointing to the full itinerary. */
const DAY_LIMIT = 5;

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
function Todos({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation();
  const todos = useTripTodos(trip);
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
  // Weather at the day's first located place, else the trip's first located place.
  const located =
    activities
      .map((activity) => places.get(activity.selected_location_id ?? ''))
      .find((place) => place && coordinate(place)) ??
    plan?.selected_locations.find((place) => coordinate(place));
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
        <p className="text-sm text-muted-foreground">{t('overview.day.endedBody')}</p>
        {openLink}
      </>
    );
  else if (!plan) body = <Skeleton className="h-24 rounded-2xl" />;
  else if (activities.length === 0)
    body = (
      <div className="grid h-full place-items-center gap-3 rounded-2xl border border-dashed border-border px-5 py-6 text-center">
        <span className="grid size-11 place-items-center rounded-2xl bg-primary-soft text-primary">
          <CalendarPlus className="size-5" aria-hidden="true" />
        </span>
        <div className="grid gap-1">
          <p className="text-sm font-bold text-ink">{t('overview.day.empty')}</p>
          <p className="max-w-xs text-sm text-muted-foreground">{t('overview.day.emptyBody')}</p>
        </div>
        <Link
          to="../itinerary"
          relative="path"
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground hover:bg-primary/90"
        >
          <Plus className="size-4" aria-hidden="true" />
          {t('overview.day.emptyCta')}
        </Link>
      </div>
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
  children,
}: {
  to: string;
  icon: LucideIcon;
  title: string;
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
        <>
          <span>
            {t('overview.fund.balance')}{' '}
            <span className={strong}>{formatVnd(fund.data.current_balance, i18n.language)}</span>
          </span>
          <span>
            {owed?.amount
              ? t('overview.fund.owe', { amount: formatVnd(owed.amount, i18n.language) })
              : t('overview.fund.settled')}
          </span>
        </>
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
        <>
          <span className={strong}>
            {t('overview.packing.progress', { done, total: items.length })}
          </span>
          <span
            role="progressbar"
            aria-label={t('workspace.tabs.packing')}
            aria-valuemin={0}
            aria-valuemax={items.length}
            aria-valuenow={done}
            className="h-1.5 overflow-hidden rounded-full bg-surface-muted"
          >
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${(done / items.length) * 100}%` }}
            />
          </span>
          <span>
            {mine ? t('overview.packing.mine', { count: mine }) : t('overview.packing.mineDone')}
          </span>
        </>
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
        <>
          <span className={strong}>
            {t('workspace.daysPlanned', { planned, total: dates.length })}
          </span>
          <span>
            {t('overview.plan.activities', { count: plan.data.activities.length })}
            {' · '}
            {t('overview.plan.places', { count: plan.data.selected_locations.length })}
          </span>
        </>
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
        <>
          <span className={strong}>{t('overview.prices.live', { count: live.length })}</span>
          <span>
            {alerted
              ? t('overview.prices.alert', {
                  route: routeOf(alerted),
                  price: formatVnd(alerted.last_alert_price ?? '0', i18n.language),
                })
              : t('overview.prices.noAlert')}
          </span>
        </>
      )}
    </StatusCard>
  );
}

/** Fare watching is optional in the repository set; without it the card is simply left out. */
function PricesSlot({ trip }: { trip: Trip }) {
  return useRepositories().priceWatch ? <PricesCard trip={trip} /> : null;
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
  const created = readCreated(location.state);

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
  const countdown = tripCountdown(current);
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1440px] gap-5 p-4 sm:p-6">
        {created && (
          <TripWelcome
            trip={current}
            created={created}
            onSettings={workspace?.openSettings}
            onDismiss={() => void navigate('.', { replace: true, state: null })}
          />
        )}
        <div className="flex flex-wrap items-end gap-x-4 gap-y-1 rounded-[22px] bg-primary-soft/60 px-5 py-4">
          <h2 className="text-2xl font-extrabold tracking-[-0.03em] text-ink">
            {countdown.kind === 'ongoing'
              ? t('dashboard.dayOf', { day: countdown.day, total: countdown.total })
              : t(`dashboard.countdown.${countdown.kind}`, {
                  count: 'count' in countdown ? countdown.count : 0,
                })}
          </h2>
          <p className="pb-0.5 text-sm text-muted-foreground">
            {formatTripRange(current.start_at, current.end_at, current.timezone, i18n.language)}
          </p>
        </div>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="grid gap-5">
            <Todos trip={current} />
            <DayPanel trip={current} plan={plan.data} />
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
