import { useMemo } from 'react';
import { dayJourney, type Stop } from '../itinerary-model';
import type { Plan } from '../plan-repository';
import { useRouteLegs } from '../queries';
import { routeOf } from './proposal-model';
import type { PlannerState } from './use-planner';

/** The suggested day on the map, or the way the group would have gone. Null without a plan. */
export function usePlannerMap(
  { open, proposal, days, day, side }: PlannerState,
  plan: Plan | undefined,
  stops: Stop[],
  timeZone: string,
  showRoute: boolean,
) {
  const journey = useMemo(() => {
    const shown = days.find((item) => item.date === day);
    if (!open || !proposal || !plan || !shown) return null;
    return dayJourney([routeOf(shown, side, proposal, plan, timeZone)], stops, {
      numberVisits: true,
    });
  }, [open, proposal, days, day, side, plan, stops, timeZone]);
  const legs = useRouteLegs(
    showRoute && journey ? journey.visits : [],
    proposal?.scope.travel_mode,
  );
  return journey && { stops: journey.markers, legs };
}
