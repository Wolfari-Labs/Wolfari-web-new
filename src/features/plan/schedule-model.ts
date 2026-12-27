import { clockOf, minutesOf } from '@/lib/clock';
import {
  activityDate,
  byPosition,
  dayOrder,
  hasLocalTime,
  localTime,
  zonedInstant,
} from './itinerary-model';
import type { Activity, ActivityChange, Coordinate, RouteMode } from './plan-repository';
import { insertInDay } from './reorder-model';
import { haversineKm } from './route-order-model';

/** One activity of a day, in minutes from that day's midnight in the trip time zone. */
export interface Visit {
  id: string;
  /** null: planned for the day, without a time. */
  start: number | null;
  /** Minutes it lasts. An activity without a time counts as an hour once it gets one. */
  length: number;
}
type Timed = Visit & { start: number };
/** Minutes to allow between two activities; 0 when they are at the same place or it is unknown. */
export type Travel = (from: string, to: string) => number;

/** What a day looks like once an activity is dropped on it. */
export interface Landing {
  /** The day's activities in their new order. */
  list: Visit[];
  moved: Visit;
  /** Later activities pushed back so they still fit. */
  later: Visit[];
  /** The day has no room left: the activity keeps the day but loses its time. */
  full: boolean;
}

export interface Shift {
  id: string;
  change: ActivityChange;
}

const STEP = 15;
const MIDNIGHT = 24 * 60;
/** Nothing is moved to before 6 in the morning on its own. */
const EARLIEST = 6 * 60;
const HOUR = 60;

const isTimed = (visit: Visit): visit is Timed => visit.start !== null;
const endOf = (visit: Timed) => visit.start + visit.length;
const roundUp = (minutes: number) => Math.ceil(minutes / STEP) * STEP;

/** When the day's last activity ends: where the next one is likely to start. */
export function afterLast(activities: Activity[], day: string, timeZone: string) {
  const ends = activities
    .filter((activity) => activityDate(activity, timeZone) === day)
    .map((activity) => visitOf(activity, timeZone))
    .filter(isTimed)
    .map(endOf);
  if (!ends.length) return '09:00';
  return clockOf(Math.min(MIDNIGHT - HOUR, Math.ceil(Math.max(...ends) / 5) * 5));
}

export function visitOf(activity: Activity, timeZone: string): Visit {
  const { starts_at: starts, ends_at: ends } = activity;
  return {
    id: activity.id,
    start: starts ? minutesOf(localTime(starts, timeZone)) : null,
    length: starts && ends ? Math.round((Date.parse(ends) - Date.parse(starts)) / 60_000) : HOUR,
  };
}

/** Typical speeds, only for proposing a time before the real route is known. */
const PACE: Record<RouteMode, { detour: number; kmh: number }> = {
  DRIVING: { detour: 1.35, kmh: 42 },
  WALKING: { detour: 1.25, kmh: 4.5 },
  CYCLING: { detour: 1.3, kmh: 14 },
};
export const estimateMinutes = (from: Coordinate, to: Coordinate, mode: RouteMode) =>
  ((haversineKm(from, to) * PACE[mode].detour) / PACE[mode].kmh) * 60;

/**
 * Drops `moving` between the other activities of a day. It keeps its own time when that still fits
 * between its new neighbours, travel included; otherwise it starts right after the one before it.
 * Later activities move only when it reaches them. `index` null means "wherever its time puts it".
 */
export function land({
  day,
  moving,
  index,
  travel,
  from = 0,
  to = Number.POSITIVE_INFINITY,
}: {
  /** The day's other activities, in the order on screen. */
  day: Visit[];
  moving: Visit;
  index: number | null;
  travel: Travel;
  /** When the trip starts and ends, in minutes of this day. */
  from?: number;
  to?: number;
}): Landing {
  let at = index;
  if (at === null) {
    const { start } = moving;
    const next = start === null ? -1 : day.findIndex((item) => isTimed(item) && item.start > start);
    at = next < 0 ? day.length : next;
  }
  const before = day.slice(0, at);
  const after = day.slice(at);
  const earlier = before.filter(isTimed);
  const previous = earlier.at(-1);
  const next = after.find(isTimed);
  if (moving.start === null && !next)
    return { list: [...before, moving, ...after], moved: moving, later: [], full: false };

  const earliest = previous
    ? Math.max(endOf(previous) + travel(previous.id, moving.id), ...earlier.map(endOf))
    : from;
  const latest = next
    ? next.start - travel(moving.id, next.id) - moving.length
    : Number.POSITIVE_INFINITY;
  let start = moving.start;
  if (start === null || start < earliest || start > latest) {
    const early = Math.floor(latest / STEP) * STEP;
    if (previous || !next) start = roundUp(earliest);
    else start = early >= Math.max(EARLIEST, from) ? early : Math.max(next.start, from);
  }
  const moved: Timed = { ...moving, start };
  const list: Visit[] = [...before, moved];
  const later: Timed[] = [];
  let last = moved;
  let pushing = true;
  for (const item of after) {
    if (pushing && isTimed(item)) {
      const ready = endOf(last) + travel(last.id, item.id);
      if (item.start < ready) {
        last = { ...item, start: roundUp(ready) };
        later.push(last);
        list.push(last);
        continue;
      }
      pushing = false;
    }
    list.push(item);
  }
  // An activity that already ran past midnight may keep doing so, never past the trip's end.
  const latestEnd = (visit: Visit | undefined) =>
    Math.min(to, Math.max(MIDNIGHT, visit && isTimed(visit) ? endOf(visit) : 0));
  const before24 = new Map([...day, moving].map((item) => [item.id, latestEnd(item)]));
  if ([moved, ...later].some((item) => endOf(item) > (before24.get(item.id) ?? MIDNIGHT))) {
    const free = { ...moving, start: null };
    return { list: [...day, free], moved: free, later: [], full: true };
  }
  return { list, moved, later, full: false };
}

/** Puts timed activities in time order; the ones without a time keep their places. */
export function inTimeOrder(day: Visit[]) {
  const timed = day.filter(isTimed).sort((first, second) => first.start - second.start);
  let next = 0;
  return day.map((item) => (isTimed(item) ? (timed[next++] ?? item) : item));
}

/**
 * The smallest change that ends a clash between two activities: the first one a little earlier if
 * there is room after the one before it, or the second one later. null when neither fits the day.
 */
export function mend(
  day: Visit[],
  [firstId, secondId]: [string, string],
  minutes: number,
  travel: Travel,
  to = Number.POSITIVE_INFINITY,
): { id: string; start: number; earlier: boolean } | null {
  const timed = inTimeOrder(day).filter(isTimed);
  const at = timed.findIndex((item) => item.id === firstId);
  const first = timed[at];
  const second = timed.find((item) => item.id === secondId);
  if (!first || !second) return null;
  const previous = timed[at - 1];
  if (previous) {
    const start = roundUp(endOf(previous) + travel(previous.id, first.id));
    if (start < first.start && start + first.length + minutes <= second.start)
      return { id: first.id, start, earlier: true };
  }
  const start = roundUp(endOf(first) + minutes);
  return start + second.length > Math.min(to, Math.max(MIDNIGHT, endOf(second)))
    ? null
    : { id: second.id, start, earlier: false };
}

function scheduleOf(
  visit: Visit,
  activity: Activity,
  date: string,
  timeZone: string,
): ActivityChange | null {
  const sameDay = activityDate(activity, timeZone) === date;
  if (visit.start === null)
    return sameDay && !activity.starts_at
      ? null
      : { scheduledDate: date, startsAt: null, endsAt: null };
  const clock = clockOf(visit.start);
  if (sameDay && activity.starts_at && localTime(activity.starts_at, timeZone) === clock)
    return null;
  const startsAt = zonedInstant(date, clock, timeZone);
  return {
    startsAt,
    endsAt: new Date(Date.parse(startsAt) + visit.length * 60_000).toISOString(),
  };
}

/** The Plan's activities once these changes are saved. */
export function applyShifts(activities: Activity[], shifts: Shift[]): Activity[] {
  let list = [...activities];
  for (const { id, change } of shifts) {
    list = list.map((activity) => {
      if (activity.id !== id) return activity;
      const starts = change.startsAt === undefined ? activity.starts_at : change.startsAt;
      return {
        ...activity,
        starts_at: starts,
        ends_at: change.endsAt === undefined ? activity.ends_at : change.endsAt,
        scheduled_date: starts
          ? null
          : change.scheduledDate === undefined
            ? activity.scheduled_date
            : change.scheduledDate,
      };
    });
    const { position } = change;
    const moved = list.find((activity) => activity.id === id);
    if (position === undefined || !moved) continue;
    const rest = list.filter((activity) => activity.id !== id).sort(byPosition);
    rest.splice(position, 0, moved);
    list = rest.map((activity, index) => ({ ...activity, position: index }));
  }
  return list;
}

/**
 * What to save so that `date` reads as `list`: the moved activity first, then every other one whose
 * time changed. A position is sent only when the times alone would not give this order.
 */
export function shiftsFor(
  activities: Activity[],
  date: string,
  list: Visit[],
  movedId: string,
  timeZone: string,
): Shift[] {
  const byId = new Map(activities.map((activity) => [activity.id, activity]));
  const shifts: Shift[] = [];
  for (const visit of list) {
    const activity = byId.get(visit.id);
    const change = activity && scheduleOf(visit, activity, date, timeZone);
    if (!change) continue;
    if (visit.id === movedId) shifts.unshift({ id: visit.id, change });
    else shifts.push({ id: visit.id, change });
  }
  const reads = (changes: Shift[]) =>
    dayOrder(
      applyShifts(activities, changes).filter((item) => activityDate(item, timeZone) === date),
    )
      .map((item) => item.id)
      .join();
  const wanted = list.map((visit) => visit.id);
  const moved = byId.get(movedId);
  if (!moved || reads(shifts) === wanted.join()) return shifts;
  const others = list.flatMap((visit) => {
    const activity = visit.id === movedId ? undefined : byId.get(visit.id);
    return activity ? [activity] : [];
  });
  const position = insertInDay(activities, others, moved, wanted.indexOf(movedId)).indexOf(movedId);
  const [own, ...rest] = shifts;
  return own?.id === movedId
    ? [{ id: movedId, change: { ...own.change, position } }, ...rest]
    : [{ id: movedId, change: { position } }, ...shifts];
}

/** The changes that put everything back as it was in `activities`. */
export function undoShifts(activities: Activity[], shifts: Shift[]): Shift[] {
  const order = [...activities].sort(byPosition).map((activity) => activity.id);
  return shifts.flatMap(({ id, change }) => {
    const activity = activities.find((item) => item.id === id);
    if (!activity) return [];
    const before: ActivityChange = activity.starts_at
      ? { startsAt: activity.starts_at, endsAt: activity.ends_at }
      : { scheduledDate: activity.scheduled_date, startsAt: null, endsAt: null };
    return [
      {
        id,
        change: {
          ...('startsAt' in change ? before : {}),
          ...(change.position === undefined ? {} : { position: order.indexOf(id) }),
        },
      },
    ];
  });
}

/** Whether the plan still holds exactly what these changes saved (nobody edited it since). */
export function stillSaved(activities: Activity[], shifts: Shift[]) {
  const same = (saved: string | null, sent: string | null | undefined) =>
    sent === undefined || (saved && sent ? Date.parse(saved) === Date.parse(sent) : saved === sent);
  return shifts.every(({ id, change }) => {
    const activity = activities.find((item) => item.id === id);
    return (
      activity &&
      same(activity.starts_at, change.startsAt) &&
      same(activity.ends_at, change.endsAt) &&
      (change.scheduledDate === undefined || activity.scheduled_date === change.scheduledDate)
    );
  });
}

/** Every changed time exists on that day's clock and lies inside the trip. */
export function shiftsAllowed(
  shifts: Shift[],
  date: string,
  timeZone: string,
  trip: { start_at: string; end_at: string } | undefined,
) {
  return shifts.every(({ change: { startsAt, endsAt } }) => {
    if (!startsAt || !endsAt) return true;
    return (
      hasLocalTime(startsAt, date, localTime(startsAt, timeZone), timeZone) &&
      (!trip ||
        (Date.parse(startsAt) >= Date.parse(trip.start_at) &&
          Date.parse(endsAt) <= Date.parse(trip.end_at)))
    );
  });
}
