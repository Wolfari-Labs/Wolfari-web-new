import type { Trip } from '@/features/trips/trips-repository';
import { config } from '@/lib/config';
import type { Activity, Coordinate, Location, Plan } from './plan-repository';

// These formatters are shared by every row and conflict check, including drag renders.
function zoneFormatter(locale: string, options: Intl.DateTimeFormatOptions) {
  const cache = new Map<string, Intl.DateTimeFormat>();
  return (timeZone: string) => {
    let formatter = cache.get(timeZone);
    if (!formatter) {
      formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone });
      cache.set(timeZone, formatter);
    }
    return formatter;
  };
}
const dateFormat = zoneFormatter('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });
const clockFormat = zoneFormatter('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const offsetFormat = zoneFormatter('en-US', { timeZoneName: 'longOffset' });

/** The calendar date (YYYY-MM-DD) an instant falls on in `timeZone`. */
export function localDate(instant: string | Date, timeZone: string) {
  return dateFormat(timeZone).format(new Date(instant));
}

/** Wall-clock HH:mm of an instant in `timeZone`. */
export function localTime(instant: string, timeZone: string) {
  return clockFormat(timeZone).format(new Date(instant));
}

/** Resolve a wall clock with the offsets on either side of a possible daylight-saving
 * transition. For repeated times use the first occurrence. For a skipped time, advance
 * through the gap and let the activity form reject the non-matching clock explicitly. */
export function localTimestamp(date: string, time: string, timeZone: string) {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const zone = offsetFormat(timeZone);
  const offsetAt = (instant: number) => {
    const name = zone.formatToParts(instant).find((part) => part.type === 'timeZoneName')?.value;
    const match = /^GMT([+-])(\d{2}):(\d{2})/.exec(name ?? '');
    return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : 0;
  };
  const offsets = [offsetAt(wall - 86_400_000), offsetAt(wall + 86_400_000)];
  const [before = 0, after = 0] = offsets;
  const offset = offsets.find((minutes) => offsetAt(wall - minutes * 60_000) === minutes) ?? before;
  const at = wall - offset * 60_000;
  if (before !== after && offsetAt(at) !== offset) return new Date(at).toISOString();
  const abs = Math.abs(offset);
  const sign = offset < 0 ? '-' : '+';
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date}T${time}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** The instant of a wall-clock `time` on calendar `date` in `timeZone`. */
export function zonedInstant(date: string, time: string, timeZone: string) {
  return new Date(localTimestamp(date, time, timeZone)).toISOString();
}

export function hasLocalTime(instant: string, date: string, time: string, timeZone: string) {
  return localDate(instant, timeZone) === date && localTime(instant, timeZone) === time;
}

/** Round-trip a datetime-local field in the trip's time zone, independent of the device. */
export const deadlineLocal = (instant: string | null, zone: string) =>
  instant ? `${localDate(instant, zone)}T${localTime(instant, zone)}` : '';

/** Empty clears a deadline. Invalid wall clocks (including a DST gap) cannot be saved. */
export function deadlineInstant(value: string, zone: string) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || !Number.isFinite(Date.parse(value + 'Z')))
    return undefined;
  const day = value.slice(0, 10),
    time = value.slice(11);
  const at = zonedInstant(day, time, zone);
  return hasLocalTime(at, day, time, zone) ? at : undefined;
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
export function activityDate(
  activity: Pick<Activity, 'scheduled_date' | 'starts_at'>,
  timeZone: string,
) {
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
 * ORDER_ONLY can deliberately move an activity while keeping its time. The itinerary, map
 * and move previews must read the same persisted slots after a refresh. Legacy plans put
 * timed visits in chronological order within their slots.
 */
export function dayOrder(list: Activity[]) {
  if (config.travelDss.optimize) return [...list].sort(byPosition);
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
  if (!String(location.latitude ?? '').trim() || !String(location.longitude ?? '').trim())
    return null;
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
}

export interface Stop {
  location: Location;
  /** 1-based number shown on the list and the map. */
  number: number;
  /** A day's route can return to the same pin several times. */
  visitNumbers?: (number | 'A' | 'B')[];
  coordinate: Coordinate | null;
  /** Distinct days with an activity at this stop, sorted. */
  dates: string[];
  activities: Activity[];
}

/** The trip's picked places in plan order, each with the days and activities planned there. */
export function buildStops(plan: Plan, timeZone: string): Stop[] {
  const byPlace = new Map<string, Activity[]>();
  for (const item of plan.activities) {
    const id = item.selected_location_id;
    if (!id) continue;
    const list = byPlace.get(id);
    if (list) list.push(item);
    else byPlace.set(id, [item]);
  }
  return plan.selected_locations.map((location, index) => {
    const activities = (byPlace.get(location.id) ?? []).sort(
      config.travelDss.optimize
        ? (first, second) =>
            (activityDate(first, timeZone) ?? '9999-12-31').localeCompare(
              activityDate(second, timeZone) ?? '9999-12-31',
            ) || byPosition(first, second)
        : byTimeThenPosition,
    );
    const dates = [
      ...new Set(
        activities.map((activity) => activityDate(activity, timeZone)).filter((d) => d !== null),
      ),
    ].sort();
    return { location, number: index + 1, coordinate: coordinate(location), dates, activities };
  });
}

/** Use the same numbering in an activity row and its pin. A filtered map restarts at one. */
export function dayVisitNumbers(days: Map<string, Activity[]>, selectedDay: string | null) {
  const numbers = new Map<string, number>();
  if (!config.travelDss.optimize) return numbers;
  let offset = 0;
  for (const visits of days.values()) {
    visits.forEach((item, index) => numbers.set(item.id, offset + index + 1));
    if (!selectedDay) offset += visits.length;
  }
  return numbers;
}

/** Accept days already ordered by groupByDay. An unknown place breaks the route.
 * The synthetic gaps between dates are only query
 * boundaries and must not produce missing-route warnings on the map. */
export function dayJourney(
  days: Pick<Activity, 'selected_location_id'>[][],
  stops: Stop[],
  {
    includeUnscheduled = false,
    numberVisits = config.travelDss.optimize,
  }: {
    includeUnscheduled?: boolean;
    numberVisits?: boolean;
  } = {},
) {
  const byId = new Map(stops.map((stop) => [stop.location.id, stop]));
  const visits: (Stop | null)[] = [];
  const boundaries = new Set<number>();
  const markers = new Map<string, Stop>();
  let visitNumber = 0;
  for (const day of days) {
    if (!day.length) continue;
    if (visits.length) {
      boundaries.add(visits.length - 1);
      boundaries.add(visits.length);
      visits.push(null);
    }
    for (const item of day) {
      visitNumber++;
      const stop = byId.get(item.selected_location_id ?? '') ?? null;
      if (stop) {
        if (numberVisits) {
          const marker = markers.get(stop.location.id);
          if (marker) marker.visitNumbers?.push(visitNumber);
          else
            markers.set(stop.location.id, {
              ...stop,
              number: visitNumber,
              visitNumbers: [visitNumber],
            });
        } else markers.set(stop.location.id, stop);
        if (visits.at(-1)?.location.id === stop.location.id) continue;
      }
      visits.push(stop);
    }
  }
  // Pins outside the schedule remain selectable on the all-days map. They are never route legs.
  if (numberVisits && includeUnscheduled) {
    for (const stop of stops) {
      if (markers.has(stop.location.id)) continue;
      markers.set(stop.location.id, { ...stop, number: ++visitNumber });
    }
  }
  return { visits, boundaries, markers: [...markers.values()] };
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
