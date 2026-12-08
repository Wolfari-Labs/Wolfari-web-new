import { activityDate, tripDates } from '@/features/plan/itinerary-model';
import type { Plan } from '@/features/plan/plan-repository';
import { FORECAST_DAYS } from '@/features/weather/weather-repository.mock';
import { daysUntilStart } from './dashboard-model';
import type { Trip } from './trips-repository';

export type PreparationStep = 'itinerary' | 'packing' | 'dress' | 'weather';

export interface PreparationItem {
  step: PreparationStep;
  done: boolean;
  /** Where to deal with it, relative to the trip. */
  to: string;
  /** Interpolation values for the step's line. */
  values: Record<string, number>;
}

/**
 * What is left to prepare before the trip, read from the Plan as it stands: days without an
 * activity, your packing items not packed yet, whether anyone set a dress code, and whether the
 * forecast reaches the trip yet.
 */
export function preparationItems(trip: Trip, plan: Plan, now = new Date()): PreparationItem[] {
  const dates = tripDates(trip);
  const planned = new Set(
    plan.activities
      .map((activity) => activityDate(activity, trip.timezone))
      .filter((date) => date && dates.includes(date)),
  ).size;
  const mine = plan.packing_items.filter(
    (item) => item.assigned_member_id === trip.current_membership.id,
  );
  const packed = mine.filter((item) => item.status === 'COMPLETED').length;
  const until = daysUntilStart(trip, now);
  return [
    {
      step: 'itinerary',
      done: dates.length > 0 && planned === dates.length,
      to: 'itinerary',
      values: { planned, total: dates.length },
    },
    {
      step: 'packing',
      done: plan.packing_items.length > 0 && packed === mine.length,
      to: 'packing',
      values: { packed, total: mine.length, items: plan.packing_items.length },
    },
    {
      step: 'dress',
      done: plan.dress_codes.length > 0,
      to: 'dress-code',
      values: { count: plan.dress_codes.length },
    },
    {
      step: 'weather',
      done: until < FORECAST_DAYS,
      to: 'itinerary',
      values: { days: Math.max(0, until - FORECAST_DAYS + 1) },
    },
  ];
}
