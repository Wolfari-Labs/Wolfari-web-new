import { useTranslation } from 'react-i18next';
import { Backpack, CalendarDays, PriceWatch, Wallet } from '@/components/brand/icons';
import { useRepositories } from '@/app/repositories';
import { activityDate, tripDates } from '@/features/plan/itinerary-model';
import type { usePlan } from '@/features/plan/queries';
import { isLive, routeOf } from '@/features/price-watch/price-watch-model';
import { useWatches } from '@/features/price-watch/queries';
import { formatVnd } from '@/lib/format';
import { rowState, useSpending } from '../overview-model';
import type { Trip } from '../trips-repository';
import type { Todo } from '../workspace-badges';
import { OverviewCard, SectionRow } from './overview-card';
import styles from './trip-overview.module.css';

type PlanQuery = ReturnType<typeof usePlan>;

function PlanRow({ trip, plan }: { trip: Trip; plan: PlanQuery }) {
  const { t } = useTranslation();
  const dates = tripDates(trip);
  const planned = new Set(
    (plan.data?.activities ?? [])
      .map((activity) => activityDate(activity, trip.timezone))
      .filter((date) => date && dates.includes(date)),
  ).size;
  return (
    <SectionRow
      to="itinerary"
      icon={CalendarDays}
      name={t('workspace.tabs.itinerary')}
      state={rowState(plan)}
      meaning={t('overview.plan.planned')}
      value={t('overview.plan.days', { planned, total: dates.length })}
      progress={{ done: planned, total: dates.length }}
    />
  );
}

function FundRow({ trip, todos }: { trip: Trip; todos: Todo[] }) {
  const { t, i18n } = useTranslation();
  const { fund, total } = useSpending(trip);
  const owed = todos.find((todo) => todo.kind === 'contribute')?.amount;
  return (
    <SectionRow
      to="budget"
      icon={Wallet}
      name={t('workspace.tabs.budget')}
      state={rowState(fund)}
      meaning={t('overview.fund.balance')}
      value={fund.data ? formatVnd(fund.data.current_balance, i18n.language) : undefined}
      none={fund.data === null ? t('overview.fund.none') : undefined}
      note={
        owed
          ? t('overview.fund.owe', { amount: formatVnd(owed, i18n.language) })
          : total > 0n && t('overview.fund.spent', { amount: formatVnd(total, i18n.language) })
      }
      owed={Boolean(owed)}
    />
  );
}

function PackingRow({ trip, plan }: { trip: Trip; plan: PlanQuery }) {
  const { t } = useTranslation();
  const items = plan.data?.packing_items ?? [];
  const done = items.filter((item) => item.status === 'COMPLETED').length;
  const mine = items.filter(
    (item) => item.assigned_member_id === trip.current_membership.id && item.status !== 'COMPLETED',
  ).length;
  return (
    <SectionRow
      to="packing"
      icon={Backpack}
      name={t('overview.packing.title')}
      state={rowState(plan)}
      meaning={t('overview.packing.ready')}
      value={t('overview.packing.progress', { done, total: items.length })}
      none={plan.data && items.length === 0 ? t('overview.packing.none') : undefined}
      progress={{ done, total: items.length }}
      note={mine > 0 && t('overview.packing.mine', { count: mine })}
    />
  );
}

function PricesRow({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation();
  const watches = useWatches(trip.id);
  const all = watches.data?.pages.flatMap((page) => page.items) ?? [];
  const alerted = all
    .filter((watch) => watch.last_alert_at && watch.last_alert_price)
    .sort((a, b) => Date.parse(b.last_alert_at ?? '') - Date.parse(a.last_alert_at ?? ''))[0];
  return (
    <SectionRow
      to="prices"
      icon={PriceWatch}
      name={t('workspace.tabs.prices')}
      state={rowState(watches)}
      meaning={t('overview.prices.watching')}
      value={t('overview.prices.live', { count: all.filter(isLive).length })}
      none={watches.data && all.length === 0 ? t('overview.prices.none') : undefined}
      note={
        alerted && (
          <>
            <span className="sr-only">
              {t('overview.prices.alert')} {routeOf(alerted)}{' '}
            </span>
            <span aria-hidden="true">
              {alerted.normalized_query.origin} → {alerted.normalized_query.destination}{' '}
            </span>
            <span className="whitespace-nowrap tabular-nums">
              {formatVnd(alerted.last_alert_price ?? '0', i18n.language)}
            </span>
          </>
        )
      }
    />
  );
}

/**
 * How far each section is, one row each. Before the trip what still has to be bought and packed
 * comes first; on the way it is the days and the money.
 */
export function TripProgress({
  trip,
  plan,
  todos,
  before,
}: {
  trip: Trip;
  plan: PlanQuery;
  todos: Todo[];
  before: boolean;
}) {
  const { t } = useTranslation();
  // Fare watching is optional in the repository set; without it the row is simply left out.
  const prices = Boolean(useRepositories().priceWatch) && <PricesRow trip={trip} />;
  const itinerary = <PlanRow trip={trip} plan={plan} />;
  const fund = <FundRow trip={trip} todos={todos} />;
  const packing = <PackingRow trip={trip} plan={plan} />;
  return (
    <OverviewCard title={t('dashboard.progress')} className={styles.grows}>
      <ul className={styles.rows}>
        {before ? (
          <>
            {packing}
            {prices}
            {fund}
            {itinerary}
          </>
        ) : (
          <>
            {itinerary}
            {fund}
            {packing}
            {prices}
          </>
        )}
      </ul>
    </OverviewCard>
  );
}
