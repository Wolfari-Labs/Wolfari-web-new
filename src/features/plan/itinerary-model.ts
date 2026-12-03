import type { Trip } from '@/features/trips/trips-repository';
import type { Activity, Coordinate, Location, Plan } from './plan-repository';

/** The calendar date (YYYY-MM-DD) an instant falls on in `timeZone`. */
export function localDate(instant: string | Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(instant));
}

/** Wall-clock HH:mm of an instant in `timeZone`. */
export function localTime(instant: string, timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(instant));
}

function offsetOf(date: string, timeZone: string) {
  const name =
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(new Date(`${date}T12:00:00Z`))
      .find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
  const match = /GMT([+-]\d{2}):?(\d{2})?/.exec(name);
  return match ? `${match[1]}:${match[2] ?? '00'}` : '+00:00';
}

/** The instant of a wall-clock `time` on calendar `date` in `timeZone`. */
export function zonedInstant(date: string, time: string, timeZone: string) {
  return new Date(`${date}T${time}:00${offsetOf(date, timeZone)}`).toISOString();
}

/** Every calendar day of the trip, first to last, in the trip time zone. */
export function tripDates(trip: Pick<Trip, 'start_at' | 'end_at' | 'timezone'>) {
  const first = Date.parse(localDate(trip.start_at, trip.timezone));
  const last = Date.parse(localDate(new Date(Date.parse(trip.end_at) - 1), trip.timezone));
  const dates: string[] = [];
  for (let day = first; day <= Math.max(first, last); day += 86_400_000)
    dates.push(new Date(day).toISOString().slice(0, 10));
  return dates;
}

/** The day an activity is planned for: its calendar date, or the day its start time falls on. */
export function activityDate(activity: Activity, timeZone: string) {
  if (activity.scheduled_date) return activity.scheduled_date;
  return activity.starts_at ? localDate(activity.starts_at, timeZone) : null;
}

/** Timed activities first by start time, then day-only ones in plan order. */
export function byTimeThenPosition(first: Activity, second: Activity) {
  if (first.starts_at && second.starts_at)
    return Date.parse(first.starts_at) - Date.parse(second.starts_at);
  if (first.starts_at !== second.starts_at) return first.starts_at ? -1 : 1;
  return first.position - second.position;
}

/** The saved Plan order: position, then id so equal positions stay stable. */
export const byPosition = (first: Activity, second: Activity) =>
  first.position - second.position || first.id.localeCompare(second.id);

const startOf = (activity: Activity) =>
  activity.starts_at ? Date.parse(activity.starts_at) : Number.NaN;

/**
 * One day's activities in the order they are shown and moved. Day-only activities keep their place
 * in the Plan order; timed ones fill the other places by start time. The server keeps start times in
 * order whenever a day is reordered, so after any move this is exactly the saved order.
 */
export function dayOrder(list: Activity[]) {
  const timed = list
    .filter((activity) => activity.starts_at)
    .sort((first, second) => startOf(first) - startOf(second) || byPosition(first, second));
  let next = 0;
  return [...list]
    .sort(byPosition)
    .map((activity) => (activity.starts_at ? (timed[next++] ?? activity) : activity));
}

export function coordinate(location: Location): Coordinate | null {
  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);
  if (location.latitude === null || location.longitude === null) return null;
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null;
}

export interface Stop {
  location: Location;
  /** 1-based number shown on the list and the map. */
  number: number;
  coordinate: Coordinate | null;
  /** Distinct days with an activity at this stop, sorted. */
  dates: string[];
  activities: Activity[];
}

/** The trip's picked places in plan order, each with the days and activities planned there. */
export function buildStops(plan: Plan, timeZone: string): Stop[] {
  return plan.selected_locations.map((location, index) => {
    const activities = plan.activities
      .filter((activity) => activity.selected_location_id === location.id)
      .sort(byTimeThenPosition);
    const dates = [
      ...new Set(
        activities.map((activity) => activityDate(activity, timeZone)).filter((d) => d !== null),
      ),
    ].sort();
    return { location, number: index + 1, coordinate: coordinate(location), dates, activities };
  });
}

/** Activities grouped by trip day; days outside the trip or without a date go to `unscheduled`. */
export function groupByDay(plan: Plan, dates: string[], timeZone: string) {
  const days = new Map(dates.map((date) => [date, [] as Activity[]]));
  const unscheduled: Activity[] = [];
  for (const activity of plan.activities) {
    const date = activityDate(activity, timeZone);
    const list = date ? days.get(date) : undefined;
    (list ?? unscheduled).push(activity);
  }
  for (const [date, list] of days) days.set(date, dayOrder(list));
  return { days, unscheduled: dayOrder(unscheduled) };
}
