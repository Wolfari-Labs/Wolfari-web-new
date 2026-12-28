import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Check, ChevronRight, Plus } from 'lucide-react';
import { useRepositories } from '@/app/repositories';
import { BrandIcon, type BrandIconName } from '@/components/brand/brand-icon';
import { Skeleton } from '@/components/ui/card';
import { MemberAvatar } from '@/features/account/components/profile-avatar';
import { InviteDialog } from '@/features/crew/components/crew-dialogs';
import { useFund } from '@/features/fund/queries';
import { activityDate, tripDates } from '@/features/plan/itinerary-model';
import type { usePlan } from '@/features/plan/queries';
import { isLive } from '@/features/price-watch/price-watch-model';
import { useWatches } from '@/features/price-watch/queries';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { rowState, useSpending, type RowState } from '../overview-model';
import { useTripMembers, useTripRecap } from '../queries';
import type { Trip } from '../trips-repository';
import type { Todo, TodoKind } from '../workspace-badges';
import styles from './trip-overview.module.css';

type PlanQuery = ReturnType<typeof usePlan>;

/** One line of a box: what it is and its number, opening the section it is read from. */
function Row({
  to,
  icon,
  name,
  state = 'ready',
  value,
  progress,
  arrow = false,
}: {
  to: string;
  icon: BrandIconName;
  name: string;
  state?: RowState;
  value: string;
  progress?: { done: number; total: number };
  arrow?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <li>
      <Link to={`../${to}`} relative="path" className={styles.row}>
        <BrandIcon name={icon} />
        <span>{name}</span>{' '}
        {state === 'pending' ? (
          <Skeleton className="h-5 w-14" />
        ) : (
          <b>{state === 'error' ? t('overview.unavailable') : value}</b>
        )}
        {arrow && <ChevronRight aria-hidden="true" />}
        {progress && state === 'ready' && (
          <span
            role="progressbar"
            aria-label={name}
            aria-valuemin={0}
            aria-valuemax={Math.max(1, progress.total)}
            aria-valuenow={progress.done}
            className={styles.bar}
          >
            <i style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
          </span>
        )}
      </Link>
    </li>
  );
}

function Box({
  title,
  count,
  className,
  children,
}: {
  title: string;
  count?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className={cn(styles.panel, styles.box, className)}>
      <h2>
        {title}
        {count ? <b>{count}</b> : null}
      </h2>
      {children}
    </section>
  );
}

const TODO_ICON: Record<TodoKind, BrandIconName> = {
  contribute: 'fund',
  confirmTransfers: 'fund',
  approveExpenses: 'receipt',
  packing: 'packing',
  conflicts: 'warning',
  invitations: 'invitation',
};
/** Money first. Before the trip packing comes ahead of the schedule, on the way after it. */
const TODO_ORDER: TodoKind[] = ['contribute', 'confirmTransfers', 'approveExpenses'];
const orderOf = (before: boolean): TodoKind[] => [
  ...TODO_ORDER,
  ...(before ? (['packing', 'conflicts'] as const) : (['conflicts', 'packing'] as const)),
  'invitations',
];

/** Everything waiting on you, each line opening the place to deal with it. */
export function TodoBox({ todos, before }: { todos: Todo[]; before: boolean }) {
  const { t, i18n } = useTranslation();
  if (todos.length === 0)
    return (
      <Box title={t('overview.todos.title')} className={styles.clear}>
        <p>
          <i aria-hidden="true">
            <Check strokeWidth={2.4} />
          </i>
          {t('overview.todos.clear')}
        </p>
      </Box>
    );
  const order = orderOf(before);
  return (
    <Box title={t('overview.todos.title')} count={todos.length} className={styles.todo}>
      <ul>
        {[...todos]
          .sort((first, second) => order.indexOf(first.kind) - order.indexOf(second.kind))
          .map((todo) => (
            <Row
              key={todo.kind}
              to={todo.to}
              icon={TODO_ICON[todo.kind]}
              name={t(`overview.todos.${todo.kind}`)}
              value={todo.amount ? formatVnd(todo.amount, i18n.language) : String(todo.count)}
              arrow
            />
          ))}
      </ul>
    </Box>
  );
}

/** How many fares the group is watching. */
function WatchRow({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const watches = useWatches(trip.id);
  const live = watches.data?.pages.flatMap((page) => page.items).filter(isLive).length ?? 0;
  return (
    <Row
      to="prices"
      icon="price"
      name={t('overview.prepare.watches')}
      state={rowState(watches)}
      value={String(live)}
    />
  );
}

/** How far the trip is prepared: days planned, things packed, money left and fares watched. */
export function PrepareBox({ trip, plan }: { trip: Trip; plan: PlanQuery }) {
  const { t, i18n } = useTranslation();
  const watching = Boolean(useRepositories().priceWatch);
  const fund = useFund(trip.id);
  const dates = tripDates(trip);
  const planned = new Set(
    (plan.data?.activities ?? [])
      .map((activity) => activityDate(activity, trip.timezone))
      .filter((date) => date && dates.includes(date)),
  ).size;
  const items = plan.data?.packing_items ?? [];
  const packed = items.filter((item) => item.status === 'COMPLETED').length;
  return (
    <Box title={t('overview.prepare.title')} className={styles.prep}>
      <ul>
        <Row
          to="itinerary"
          icon="plan"
          name={t('workspace.tabs.itinerary')}
          state={rowState(plan)}
          value={`${planned}/${dates.length}`}
          progress={{ done: planned, total: dates.length }}
        />
        <Row
          to="packing"
          icon="packing"
          name={t('workspace.tabs.packing')}
          state={rowState(plan)}
          value={`${packed}/${items.length}`}
          progress={{ done: packed, total: items.length }}
        />
        <Row
          to="budget"
          icon="fund"
          name={t('overview.prepare.fund')}
          state={rowState(fund)}
          value={
            fund.data
              ? formatVnd(fund.data.current_balance, i18n.language)
              : t('overview.prepare.noFund')
          }
        />
        {watching && <WatchRow trip={trip} />}
      </ul>
    </Box>
  );
}

/** What a finished trip came to. */
export function SummaryBox({ trip, plan }: { trip: Trip; plan: PlanQuery }) {
  const { t, i18n } = useTranslation();
  const { fund, expenses, total } = useSpending(trip);
  const { data: recap } = useTripRecap(trip, plan.data?.plan_version);
  const noFund = fund.data === null;
  return (
    <Box title={t('overview.recap.title')} className={styles.todo}>
      <ul>
        <Row
          to="budget"
          icon="receipt"
          name={t('overview.recap.spent')}
          state={noFund ? 'ready' : rowState(fund, expenses)}
          value={noFund ? t('overview.prepare.noFund') : formatVnd(total, i18n.language)}
          arrow
        />
        <Row
          to="budget"
          icon="fund"
          name={t('overview.prepare.fund')}
          state={rowState(fund)}
          value={
            fund.data
              ? formatVnd(fund.data.current_balance, i18n.language)
              : t('overview.prepare.noFund')
          }
          arrow
        />
        <Row
          to="itinerary"
          icon="map"
          name={t('overview.recap.places')}
          state={rowState(plan)}
          value={String(recap?.places.planned ?? plan.data?.selected_locations.length ?? 0)}
          arrow
        />
      </ul>
    </Box>
  );
}

/** Who came along. */
export function CrewBox({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const members = useTripMembers(trip.id);
  const crew = [...(members.data ?? [])].sort(
    (first, second) => Number(second.role === 'OWNER') - Number(first.role === 'OWNER'),
  );
  return (
    <Box title={t('overview.recap.crew')} className={styles.crew}>
      {members.isPending ? (
        <Skeleton className="h-28 rounded-2xl" />
      ) : members.isError ? (
        <p className="text-muted-foreground">{t('overview.unavailable')}</p>
      ) : (
        <ul>
          {crew.map((member) => (
            <li key={member.id}>
              <span aria-hidden="true" className="contents">
                <MemberAvatar
                  member={member}
                  name={member.display_name ?? '?'}
                  className="size-11 text-sm ring-0"
                />
              </span>
              <span className="min-w-0 truncate">{member.display_name ?? '?'}</span>
            </li>
          ))}
        </ul>
      )}
    </Box>
  );
}

/** A trip with nothing in it yet: four places to begin, instead of boxes full of zeros. */
export function Starters({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const watching = Boolean(useRepositories().priceWatch);
  const canInvite = trip.permissions.can_invite && !trip.archived_at;
  const links: { to: string; icon: BrandIconName; name: string }[] = [
    { to: 'packing', icon: 'packing', name: t('workspace.tabs.packing') },
    { to: 'budget', icon: 'fund', name: t('workspace.tabs.budget') },
    ...(watching
      ? [{ to: 'prices', icon: 'price' as const, name: t('workspace.tabs.prices') }]
      : []),
    ...(canInvite ? [] : [{ to: 'crew', icon: 'crew' as const, name: t('workspace.tabs.crew') }]),
  ];
  const face = (icon: BrandIconName, name: string) => (
    <>
      <BrandIcon name={icon} />
      {name}
      <Plus strokeWidth={2.4} aria-hidden="true" />
    </>
  );
  return (
    <div className={styles.four}>
      {links.map((link) => (
        <Link
          key={link.to}
          to={`../${link.to}`}
          relative="path"
          className={cn(styles.panel, styles.add)}
        >
          {face(link.icon, link.name)}
        </Link>
      ))}
      {canInvite && (
        <InviteDialog
          tripId={trip.id}
          trigger={
            <button type="button" className={cn(styles.panel, styles.add)}>
              {face('crew', t('workspace.invite'))}
            </button>
          }
        />
      )}
    </div>
  );
}
