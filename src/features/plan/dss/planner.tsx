import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Trip } from '@/features/trips/trips-repository';
import { cn } from '@/lib/utils';
import sky from '../components/day-view.module.css';
import type { Stop } from '../itinerary-model';
import type { Plan } from '../plan-repository';
import type { PlaceActions } from './left-out';
import { PlannerResult } from './planner-result';
import { PlannerSetup } from './planner-setup';
import { PlannerWaiting } from './planner-waiting';
import type { PlannerState } from './use-planner';

/** "Gợi ý lịch": choose, wait a moment, look at the plan, use it. */
export function Planner({
  tripId,
  trip,
  plan,
  stops,
  planner,
  actions,
  mapShown,
  onShow,
  onMap,
  onNear,
}: {
  tripId: string;
  trip: Trip;
  plan: Plan;
  stops: Stop[];
  planner: PlannerState;
  actions: PlaceActions;
  mapShown: boolean;
  /** Another screen of the panel is up: start reading it from the top. */
  onShow: (screen: 'setup' | 'waiting' | 'result') => void;
  onMap: () => void;
  onNear: (locationId: string | null) => void;
}) {
  const { t } = useTranslation();
  const { proposal, scope, task, close } = planner;
  const root = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const screen = task === 'planning' ? 'waiting' : proposal ? 'result' : 'setup';
  const show = useRef(onShow);
  useEffect(() => {
    show.current = onShow;
  });
  useEffect(() => {
    show.current(screen);
    if (screen !== 'result') title.current?.focus({ preventScroll: true });
  }, [screen]);
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        // Under an enlarged map the panel is out of reach, and Escape shrinks the map.
        !root.current?.closest('[inert]') &&
        !document.querySelector(
          '[role="dialog"],[role="alertdialog"],[role="menu"],[data-radix-popper-content-wrapper]',
        )
      )
        close();
    }
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [close]);
  return (
    <section
      ref={root}
      aria-label={t('planner.title')}
      className={cn(
        sky.plan,
        'mx-auto flex min-h-dvh w-full max-w-3xl flex-col px-4 sm:px-8 lg:min-h-full',
      )}
    >
      <header className="sticky top-0 z-20 -mx-4 flex items-center justify-between gap-3 bg-background py-3 pr-2 pl-4 sm:-mx-8 sm:pr-6 sm:pl-8">
        <h2
          ref={title}
          tabIndex={-1}
          className="text-[22px] leading-8 font-bold tracking-[-0.3px] text-ink outline-none"
        >
          {t('planner.title')}
        </h2>
        <Button size="icon" variant="ghost" aria-label={t('common.close')} onClick={close}>
          <X aria-hidden="true" />
        </Button>
      </header>
      {screen === 'waiting' ? (
        <PlannerWaiting
          tripId={tripId}
          stops={scope?.chosen ?? []}
          count={scope?.chosen.length ?? 0}
          onStop={planner.stop}
        />
      ) : proposal ? (
        <PlannerResult
          tripId={tripId}
          plan={plan}
          stops={stops}
          timeZone={trip.timezone}
          proposal={proposal}
          planner={planner}
          actions={actions}
          mapShown={mapShown}
          onMap={onMap}
          onNear={onNear}
        />
      ) : (
        scope && (
          <PlannerSetup
            tripId={tripId}
            trip={trip}
            plan={plan}
            stops={stops}
            scope={scope}
            planner={planner}
          />
        )
      )}
    </section>
  );
}
