import { useLocation, useNavigate, useOutletContext, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { useFund } from '@/features/fund/queries';
import { usePlan } from '@/features/plan/queries';
import { CrewBox, PrepareBox, Starters, SummaryBox, TodoBox } from '../components/overview-boxes';
import { PendingDestinations } from '../components/pending-destinations';
import styles from '../components/trip-overview.module.css';
import { TripScene } from '../components/trip-scene';
import { TripWelcome } from '../components/trip-welcome';
import { readCreated } from '../create-trip-followups';
import { daysUntilStart, tripCountdown } from '../dashboard-model';
import { useTrip } from '../queries';
import type { Trip } from '../trips-repository';
import { useTripTodos } from '../workspace-badges';
import type { WorkspaceContext } from './trip-workspace-page';

/** Under the photo: what waits on you and how far the trip is, or where to begin a new one. */
function CurrentBoxes({ trip, plan }: { trip: Trip; plan: ReturnType<typeof usePlan> }) {
  const todos = useTripTodos(trip);
  const fund = useFund(trip.id);
  const untouched =
    plan.data?.activities.length === 0 &&
    plan.data.packing_items.length === 0 &&
    fund.data === null &&
    todos.length === 0;
  if (untouched) return <Starters trip={trip} />;
  return (
    <div className={styles.low}>
      <TodoBox todos={todos} before={daysUntilStart(trip) > 0} />
      <PrepareBox trip={trip} plan={plan} />
    </div>
  );
}

/**
 * The trip at a glance. It adds nothing of its own: every figure is read from the section it links
 * to, and what it shows first follows where the trip is, before, under way or over.
 */
export function OverviewPage() {
  const { t } = useTranslation();
  const { tripId = '' } = useParams();
  const trip = useTrip(tripId);
  const plan = usePlan(tripId);
  const location = useLocation();
  const navigate = useNavigate();
  const workspace = useOutletContext<WorkspaceContext | undefined>();

  if (trip.isError)
    return (
      <div className="p-6">
        <ErrorState error={trip.error} onRetry={() => void trip.refetch()} />
      </div>
    );
  if (trip.isPending)
    return (
      <div role="status" aria-label={t('common.loading')} className="grid gap-4 p-6">
        <Skeleton className="h-120 rounded-[22px]" />
        <Skeleton className="h-48 rounded-[22px]" />
      </div>
    );

  const current = trip.data;
  // Set by the create dialog on this history entry; dismissing clears it for good.
  const created = readCreated(location.state, current);
  const unfinished =
    created &&
    (created.coverFailed ||
      created.invitesFailed.length > 0 ||
      created.pendingDestinations.length > 0);
  const { kind } = tripCountdown(current);
  const over = kind === 'done' || kind === 'archived';
  return (
    <div className={styles.page}>
      <div className={styles.main}>
        {unfinished && !over ? (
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
            initial={over ? created?.pendingDestinations : undefined}
          />
        )}
        <TripScene key={current.id} trip={current} plan={plan} over={over} />
        {over ? (
          <div className={styles.low}>
            <SummaryBox trip={current} plan={plan} />
            <CrewBox trip={current} />
          </div>
        ) : (
          <CurrentBoxes trip={current} plan={plan} />
        )}
      </div>
    </div>
  );
}
