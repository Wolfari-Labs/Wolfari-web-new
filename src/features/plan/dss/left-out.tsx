import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import type { Choices } from './choices';
import { StopPhoto } from './place-photo';
import { PACES } from './planner-types';
import { leftOutReason, type Fix } from './reasons';
import type { LeftOut } from './proposal-model';
import type { PlannerState } from './use-planner';

/** What the itinerary page can do for a place the planner could not fit. */
export interface PlaceActions {
  /** Moves its pin; absent without permission. */
  onPin?: (locationId: string) => void;
  /** Opens the add form of a day with this place. */
  onSchedule?: (locationId: string) => void;
  /** Opens the edit form of an activity. */
  onEdit?: (activityId: string) => void;
}

/** The first thing on this list that would really help here. */
function helpFor(
  { stop, activity }: LeftOut,
  wanted: Fix,
  planner: PlannerState,
  actions: PlaceActions,
): { fix: Fix; run: () => void } | null {
  const { choices, change, suggest } = planner;
  const retry = (patch: Partial<Choices>) => () => void suggest(patch);
  const place = stop?.location.id;
  const help: Record<Fix, (() => void) | undefined | false> = {
    packed: choices.pace !== 'PACKED' && retry({ pace: PACES[PACES.indexOf(choices.pace) + 1] }),
    whole: choices.dates !== null && retry({ dates: null }),
    pin: place && actions.onPin ? () => actions.onPin?.(place) : undefined,
    place: activity && actions.onEdit ? () => actions.onEdit?.(activity.id) : undefined,
    schedule:
      activity && actions.onEdit
        ? () => actions.onEdit?.(activity.id)
        : place && actions.onSchedule
          ? () => actions.onSchedule?.(place)
          : undefined,
    skip: !activity && place ? () => change({ skipped: [...choices.skipped, place] }) : undefined,
  };
  for (const fix of [wanted, wanted === 'place' ? 'pin' : 'schedule', 'skip'] as const) {
    const run = help[fix];
    if (run) return { fix, run };
  }
  return null;
}

/** Calm, not an error: what did not make it, why, and one way forward. */
export function LeftOutList({
  tripId,
  items,
  planner,
  actions,
}: {
  tripId: string;
  items: LeftOut[];
  planner: PlannerState;
  actions: PlaceActions;
}) {
  const { t } = useTranslation();
  const { skipped } = planner.choices;
  const shown = items.filter(
    ({ activity, stop }) => activity || !stop || !skipped.includes(stop.location.id),
  );
  if (!shown.length) return null;
  return (
    <section aria-labelledby="planner-left">
      <h3 id="planner-left" className="text-[17px] leading-6 font-semibold text-ink">
        {t('planner.result.left')}
      </h3>
      <ul className="mt-2 divide-y divide-border">
        {shown.map((item) => {
          const [reason, wanted] = leftOutReason(item.reason);
          const help = helpFor(item, wanted, planner, actions);
          return (
            <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
              {item.stop && (
                <StopPhoto tripId={tripId} stop={item.stop} className="size-12 rounded-[12px]" />
              )}
              <div className="min-w-0 flex-1 basis-40">
                <p className="text-[15px] leading-6 font-semibold text-ink">{item.title}</p>
                <p className="text-[14px] leading-5 text-muted-foreground">
                  {t(`planner.leftOut.${reason}`)}
                  {item.activity && ' ' + t('planner.leftOut.stays')}
                </p>
              </div>
              {help && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={planner.task !== null}
                  onClick={help.run}
                >
                  {t(`planner.fix.${help.fix}`)}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
