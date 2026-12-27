import type { components } from '@/lib/api/generated/plan';
import { localDate } from './itinerary-model';
import type { Activity, Coordinate, Location } from './plan-repository';

export type PlanConflicts = components['schemas']['PlanConflicts'];
export type PlanConflict = components['schemas']['PlanConflict'];

/** Gaps at least this long are never checked against a drive time (same as the server). */
const TRANSFER_CHECK_SECONDS = 3 * 3600;
const LONG_DAY_SECONDS = 12 * 3600;

interface Timed {
  id: string;
  start: number;
  end: number;
  date: string;
  location: string | null;
  position: number;
}

function timed(activities: Activity[], timeZone: string): Timed[] {
  return activities
    .flatMap((activity) =>
      activity.starts_at && activity.ends_at
        ? [
            {
              id: activity.id,
              start: Date.parse(activity.starts_at),
              end: Date.parse(activity.ends_at),
              date: activity.scheduled_date ?? localDate(activity.starts_at, timeZone),
              location: activity.selected_location_id,
              position: activity.position,
            },
          ]
        : [],
    )
    .filter((item) => item.end >= item.start)
    .sort((first, second) => first.start - second.start || first.position - second.position);
}

const point = (location: Location | undefined): Coordinate | null =>
  location?.latitude && location.longitude
    ? { latitude: Number(location.latitude), longitude: Number(location.longitude) }
    : null;

/**
 * The server's conflict rules, for the offline mock. The live app always asks the API
 * (`GET /trips/{id}/plan/conflicts`), so web and mobile see the same answer.
 */
export function detectConflicts(
  activities: Activity[],
  locations: Location[],
  timeZone: string,
  driveSeconds: (from: Coordinate, to: Coordinate) => number,
): PlanConflict[] {
  const none = {
    overlap_seconds: null,
    gap_seconds: null,
    travel_seconds: null,
    planned_seconds: null,
  };
  const places = new Map(locations.map((location) => [location.id, location]));
  const days = new Map<string, Timed[]>();
  const all = timed(activities, timeZone);
  for (const item of all) days.set(item.date, [...(days.get(item.date) ?? []), item]);
  const found: PlanConflict[] = [];
  for (let first = 0; first < all.length; first += 1)
    for (let second = first + 1; second < all.length; second += 1) {
      const a = all[first],
        b = all[second];
      if (!a || !b || b.start >= a.end) break;
      found.push({
        ...none,
        kind: 'OVERLAP',
        plan_date: b.date,
        activity_ids: [a.id, b.id],
        overlap_seconds: Math.max(1, Math.round((Math.min(a.end, b.end) - b.start) / 1000)),
      });
    }
  for (const [date, day] of days) {
    for (let index = 1; index < day.length; index += 1) {
      const before = day[index - 1],
        after = day[index];
      if (!before?.location || !after?.location || before.location === after.location) continue;
      const gap = Math.round((after.start - before.end) / 1000);
      const from = point(places.get(before.location)),
        to = point(places.get(after.location));
      if (gap < 0 || gap >= TRANSFER_CHECK_SECONDS || !from || !to) continue;
      const travel = Math.round(driveSeconds(from, to));
      if (travel > gap)
        found.push({
          ...none,
          kind: 'TIGHT_TRANSFER',
          plan_date: date,
          activity_ids: [before.id, after.id],
          gap_seconds: gap,
          travel_seconds: travel,
        });
    }
    let planned = 0;
    let run: { start: number; end: number } | null = null;
    for (const item of day) {
      if (run && item.start <= run.end) run.end = Math.max(run.end, item.end);
      else {
        if (run) planned += run.end - run.start;
        run = { start: item.start, end: item.end };
      }
    }
    if (run) planned += run.end - run.start;
    if (planned / 1000 > LONG_DAY_SECONDS)
      found.push({
        ...none,
        kind: 'LONG_DAY',
        plan_date: date,
        activity_ids: day.map((item) => item.id),
        planned_seconds: Math.round(planned / 1000),
      });
  }
  for (const item of all) {
    const start = localDate(new Date(item.start), timeZone);
    if (localDate(new Date(item.end - 1), timeZone) > start)
      found.push({ ...none, kind: 'PAST_MIDNIGHT', plan_date: item.date, activity_ids: [item.id] });
  }
  const order = { OVERLAP: 0, TIGHT_TRANSFER: 1, PAST_MIDNIGHT: 2, LONG_DAY: 3 };
  return found.sort(
    (first, second) =>
      first.plan_date.localeCompare(second.plan_date) || order[first.kind] - order[second.kind],
  );
}

/** Conflicts one move can end: two activities at once, or too little time to get there. */
export const isClash = ({ kind }: PlanConflict) => kind === 'OVERLAP' || kind === 'TIGHT_TRANSFER';

/** Conflicts that name an activity (long days are shown on the day, not on each row). */
export function conflictsByActivity(conflicts: PlanConflict[]) {
  const map = new Map<string, PlanConflict[]>();
  for (const conflict of conflicts) {
    if (conflict.kind === 'LONG_DAY') continue;
    // A transfer warning belongs to the activity you arrive late at.
    const owners =
      conflict.kind === 'TIGHT_TRANSFER' ? conflict.activity_ids.slice(1) : conflict.activity_ids;
    for (const id of owners) map.set(id, [...(map.get(id) ?? []), conflict]);
  }
  return map;
}

/** Timed activities a new slot on `date` would overlap, before it is saved. */
export function overlapsWith(
  activities: Activity[],
  _date: string,
  start: string,
  end: string,
  timeZone: string,
) {
  const from = Date.parse(start),
    to = Date.parse(end);
  return timed(activities, timeZone)
    .filter((item) => item.start < to && from < item.end)
    .map((item) => activities.find((activity) => activity.id === item.id))
    .filter((activity): activity is Activity => Boolean(activity));
}
