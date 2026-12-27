import { addDays, dayCount, type Day } from '@/features/trips/trip-calendar-model';

export interface TripDays {
  first: Day;
  last: Day;
}

/** Days shown on each side of the trip. */
const AROUND = 14;
/** The longest row, so a trip of many months stays light. */
const LONGEST = 120;

/**
 * The days on the strip: the trip with two weeks on each side, the next month when the trip is
 * over, or two weeks around a chosen day that falls outside both. Never earlier than `min`.
 */
export function flightDays(min: Day, trip: TripDays, chosen: Day | ''): Day[] {
  let from = addDays(trip.first, -AROUND);
  let to = addDays(trip.last, AROUND);
  if (trip.last < min) [from, to] = [min, addDays(min, 2 * AROUND + 2)];
  if (from < min) from = min;
  if (dayCount(from, to) > LONGEST) to = addDays(from, LONGEST - 1);
  if (chosen >= min && (chosen < from || chosen > to)) {
    from = addDays(chosen, -AROUND);
    to = addDays(chosen, AROUND);
    if (from < min) from = min;
  }
  return Array.from({ length: dayCount(from, to) }, (_, index) => addDays(from, index));
}

export type NearTrip =
  | { kind: 'first' | 'last' }
  | { kind: 'before' | 'after'; count: number }
  | { kind: 'during'; day: number; total: number };

/** Where a flight day falls against the trip, e.g. two days before it starts. */
export function nearTrip(day: Day, trip: TripDays): NearTrip {
  if (day === trip.first) return { kind: 'first' };
  if (day === trip.last) return { kind: 'last' };
  if (day < trip.first) return { kind: 'before', count: dayCount(day, trip.first) - 1 };
  if (day > trip.last) return { kind: 'after', count: dayCount(trip.last, day) - 1 };
  return { kind: 'during', day: dayCount(trip.first, day), total: dayCount(trip.first, trip.last) };
}
