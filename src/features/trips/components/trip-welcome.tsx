import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Check,
  ChevronRight,
  MapPinned,
  PartyPopper,
  UserPlus,
  X,
  type LucideIcon,
} from 'lucide-react';
import { AlertTriangle, ImagePlus, Route, Wallet } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { isPending } from '@/features/crew/crew-model';
import { InviteDialog } from '@/features/crew/components/crew-dialogs';
import { useInvitations } from '@/features/crew/queries';
import { useFund } from '@/features/fund/queries';
import { usePlan } from '@/features/plan/queries';
import { cn } from '@/lib/utils';
import type { FollowUpResult } from '../create-trip-followups';
import { useTripMembers } from '../queries';
import type { TripSettingsSection } from '../trip-settings-sections';
import type { Trip } from '../trips-repository';

type StepId = 'places' | 'crew' | 'schedule' | 'fund';
interface Step {
  id: StepId;
  icon: LucideIcon;
  to: string;
  done: boolean;
}

/**
 * What a new trip still needs. Each step reads the section it points to, so it ticks itself off
 * as soon as the work is done, here or anywhere else.
 */
function useSteps(trip: Trip): Step[] {
  const plan = usePlan(trip.id);
  const members = useTripMembers(trip.id);
  const canInvite = trip.permissions.can_invite === true && !trip.archived_at;
  const invitations = useInvitations(trip.id, canInvite);
  const isOwner = trip.current_membership.role === 'OWNER';
  const fund = useFund(trip.id, isOwner);
  const steps: (Step | false)[] = [
    {
      id: 'places',
      icon: MapPinned,
      to: 'explore',
      done: (plan.data?.selected_locations.length ?? 0) > 0,
    },
    canInvite && {
      id: 'crew',
      icon: UserPlus,
      to: 'crew',
      done: (members.data?.length ?? 0) > 1 || (invitations.data ?? []).some(isPending),
    },
    {
      id: 'schedule',
      icon: Route,
      to: 'itinerary',
      done: (plan.data?.activities.length ?? 0) > 0,
    },
    isOwner && { id: 'fund', icon: Wallet, to: 'budget', done: Boolean(fund.data) },
  ];
  return steps.filter((step): step is Step => Boolean(step));
}

/** What could not be done while creating the trip, each with the way to finish it. */
function Unfinished({
  trip,
  created,
  onSettings,
}: {
  trip: Trip;
  created: FollowUpResult;
  onSettings?: (section: TripSettingsSection) => void;
}) {
  const { t } = useTranslation();
  const canInvite = trip.permissions.can_invite && !trip.archived_at;
  const rows = [
    created.coverFailed && {
      key: 'cover',
      text: t('trips.welcome.coverFailed'),
      action: onSettings && (
        <Button size="sm" variant="secondary" onClick={() => onSettings('details')}>
          <ImagePlus aria-hidden="true" />
          {t('trips.welcome.coverAction')}
        </Button>
      ),
    },
    created.invitesFailed.length > 0 && {
      key: 'invites',
      text: t('trips.welcome.invitesFailed', { emails: created.invitesFailed.join(', ') }),
      action: canInvite && (
        <InviteDialog
          tripId={trip.id}
          trigger={
            <Button size="sm" variant="secondary">
              <UserPlus aria-hidden="true" />
              {t('trips.welcome.invitesAction')}
            </Button>
          }
        />
      ),
    },
    created.placesFailed.length > 0 && {
      key: 'places',
      text: t('trips.welcome.placesFailed', { names: created.placesFailed.join(', ') }),
      action: (
        <Button size="sm" variant="secondary" asChild>
          <Link to="../explore" relative="path">
            <MapPinned aria-hidden="true" />
            {t('trips.welcome.placesAction')}
          </Link>
        </Button>
      ),
    },
  ].filter((row) => Boolean(row)) as { key: string; text: string; action: ReactNode }[];
  if (rows.length === 0) return null;
  return (
    <div className="grid gap-2 rounded-2xl border border-warning/40 bg-warning-soft/50 p-3.5">
      <p className="flex items-center gap-2 text-sm font-bold text-ink">
        <AlertTriangle className="size-4 text-warning" aria-hidden="true" />
        {t('trips.form.partial')}
      </p>
      <ul className="grid gap-2">
        {rows.map((row) => (
          <li key={row.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <span className="min-w-0 flex-1">{row.text}</span>
            {row.action}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Shown on the overview right after a trip is created: what did not go through and what to do
 * next. It stays until dismissed; the steps keep their own state, so nothing is stored for it.
 */
export function TripWelcome({
  trip,
  created,
  onDismiss,
  onSettings,
}: {
  trip: Trip;
  created: FollowUpResult;
  onDismiss: () => void;
  onSettings?: (section: TripSettingsSection) => void;
}) {
  const { t } = useTranslation();
  const steps = useSteps(trip);
  const done = steps.filter((step) => step.done).length;
  return (
    <section
      aria-labelledby="trip-welcome-title"
      className="relative grid gap-4 rounded-[22px] border border-primary/30 bg-surface p-5"
    >
      <button
        type="button"
        onClick={onDismiss}
        aria-label={t('trips.welcome.dismiss')}
        className="absolute top-3 right-3 grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted hover:text-foreground"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
      <div className="flex items-start gap-3 pr-8">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
          <PartyPopper className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="trip-welcome-title" className="text-lg font-extrabold text-ink">
            {t('trips.welcome.title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('trips.welcome.body')}</p>
        </div>
      </div>

      <Unfinished trip={trip} created={created} onSettings={onSettings} />

      <div>
        <p className="mb-2 text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
          {t('trips.welcome.progress', { done, total: steps.length })}
        </p>
        <ol className="grid gap-2 sm:grid-cols-2">
          {steps.map((step) => (
            <li key={step.id}>
              <Link
                to={`../${step.to}`}
                relative="path"
                className={cn(
                  'flex items-center gap-3 rounded-2xl border border-border px-3.5 py-3 text-sm hover:bg-surface-muted',
                  step.done && 'bg-success-soft/40',
                )}
              >
                <span
                  className={cn(
                    'grid size-8 shrink-0 place-items-center rounded-full',
                    step.done ? 'bg-success text-white' : 'bg-primary-soft text-primary',
                  )}
                >
                  {step.done ? (
                    <Check className="size-4" aria-hidden="true" />
                  ) : (
                    <step.icon className="size-4" aria-hidden="true" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      'block font-semibold text-ink',
                      step.done && 'text-muted-foreground line-through',
                    )}
                  >
                    {t(`trips.welcome.steps.${step.id}.title`)}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {step.done ? t('trips.welcome.done') : t(`trips.welcome.steps.${step.id}.hint`)}
                  </span>
                </span>
                <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
