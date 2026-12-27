import { useLocation, useNavigate, useOutletContext, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Skeleton } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/states';
import { usePlan } from '@/features/plan/queries';
import { cn } from '@/lib/utils';
import { PendingDestinations } from '../components/pending-destinations';
import { TripDayBar } from '../components/trip-day-bar';
import styles from '../components/trip-overview.module.css';
import { TripPreparation } from '../components/trip-preparation';
import { TripProgress } from '../components/trip-progress';
import { TripRecap } from '../components/trip-recap';
import { TripToday, TripTodos } from '../components/trip-today';
import { TripWelcome } from '../components/trip-welcome';
import { readCreated } from '../create-trip-followups';
import { tripCountdown } from '../dashboard-model';
import { focusDay } from '../overview-model';
import { useTrip } from '../queries';
import type { Trip } from '../trips-repository';
import { useTripTodos } from '../workspace-badges';
import type { WorkspaceContext } from './trip-workspace-page';

/** A trip still ahead or under way: where it stands, today, what waits on you, how far it is. */
function CurrentTrip({
  trip,
  title,
  before,
  plan,
}: {
  trip: Trip;
  title: string;
  before: boolean;
  plan: ReturnType<typeof usePlan>;
}) {
  const todos = useTripTodos(trip);
  const focus = focusDay(trip);
  return (
    <>
      <TripDayBar trip={trip} title={title} plan={plan.data} focus={focus} />
      <div className={styles.grid}>
        <div className={cn(styles.column, 'trail')}>
          {before && !plan.isError && (
            <TripPreparation trip={trip} plan={plan.data} loading={plan.isPending} />
          )}
          <TripToday
            trip={trip}
            plan={plan.data}
            focus={focus}
            failed={plan.isError}
            className={before ? undefined : styles.grows}
          />
          <TripTodos todos={todos} />
        </div>
        <div className={cn(styles.column, 'trail')}>
          <TripProgress trip={trip} plan={plan} todos={todos} before={before} />
        </div>
      </div>
    </>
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
        <Skeleton className="h-51 rounded-[22px]" />
        <Skeleton className="h-48 rounded-[22px]" />
      </div>
    );

  const current = trip.data;
  // Set by the create dialog on this history entry; dismissing clears it for good.
  const created = readCreated(location.state, current);
  const countdown = tripCountdown(current);
  const title =
    countdown.kind === 'ongoing'
      ? t('dashboard.dayOf', { day: countdown.day, total: countdown.total })
      : t(`dashboard.countdown.${countdown.kind}`, {
          count: 'count' in countdown ? countdown.count : 0,
        });
  const over = countdown.kind === 'done' || countdown.kind === 'archived';
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1440px] p-4 sm:p-6">
        <div className={styles.page}>
          <div className={styles.stack}>
            {created && !over ? (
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
            {over ? (
              <TripRecap trip={current} title={title} plan={plan} />
            ) : (
              <CurrentTrip
                trip={current}
                title={title}
                before={countdown.kind !== 'ongoing'}
                plan={plan}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
