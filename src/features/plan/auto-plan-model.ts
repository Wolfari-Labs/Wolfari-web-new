import { activityDate, buildStops, zonedInstant } from './itinerary-model';
import type { NewActivity, Plan } from './plan-repository';

/**
 * "Plan it for me" behind the `aiPlanner` flag. The backend has no planner, so this drafts on the
 * client from what the group already chose: every picked place that no activity visits yet is
 * laid out over the trip days in route order, on the emptiest day that keeps that order, at the
 * times the pace allows. Nothing is saved until the user adds the draft; each added activity is
 * a normal Plan write.
 */
export type Pace = 'relaxed' | 'balanced' | 'packed';

/** Start times per pace; each visit lasts until the next slot or two hours. */
export const PACE_SLOTS: Record<Pace, string[]> = {
  relaxed: ['09:00', '15:00'],
  balanced: ['08:30', '13:30', '17:00'],
  packed: ['08:00', '10:30', '14:00', '17:30'],
};
const VISIT_HOURS = 2;

export interface DraftStop {
  /** Stable key for the checkbox list. */
  key: string;
  locationId: string;
  name: string;
  date: string;
  time: string;
}

const addHours = (time: string, hours: number) => {
  const [h = 0, m = 0] = time.split(':').map(Number);
  return `${String(Math.min(23, h + hours)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/** The draft: unvisited places in route order, each on the emptiest day that keeps the order. */
export function draftPlan(plan: Plan, dates: string[], timeZone: string, pace: Pace): DraftStop[] {
  const visited = new Set(
    plan.activities.flatMap((activity) =>
      activity.selected_location_id ? [activity.selected_location_id] : [],
    ),
  );
  const slots = PACE_SLOTS[pace];
  const load = new Map(dates.map((date) => [date, 0]));
  const taken = new Map(dates.map((date) => [date, new Set<string>()]));
  for (const activity of plan.activities) {
    const date = activityDate(activity, timeZone);
    if (!date || !load.has(date)) continue;
    load.set(date, (load.get(date) ?? 0) + 1);
    if (activity.starts_at) {
      const time = new Intl.DateTimeFormat('en-GB', {
        timeZone,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(new Date(activity.starts_at));
      taken.get(date)?.add(time);
    }
  }

  // The emptiest of these days; ties go to the earlier day.
  const emptiest = (days: string[]) =>
    [...days].sort((a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0) || a.localeCompare(b))[0];

  const draft: DraftStop[] = [];
  const stops = buildStops(plan, timeZone);
  // The route list flags a stop that starts before the one above it ends. To keep the route in
  // day order, a new visit goes no earlier than the last day of the stop above it and no later
  // than the first day of the next stop that already has one. If no day there has a free slot,
  // a later day, then any day, is better than leaving the place out.
  let floor: string | undefined;
  for (const [index, stop] of stops.entries()) {
    const { location } = stop;
    if (visited.has(location.id)) {
      floor = stop.dates.at(-1) ?? floor;
      continue;
    }
    const ceiling = stops.slice(index + 1).find((next) => next.dates.length)?.dates[0];
    const open = dates.filter((date) => slots.some((slot) => !taken.get(date)?.has(slot)));
    const after = open.filter((date) => !floor || date >= floor);
    const day =
      emptiest(after.filter((date) => !ceiling || date <= ceiling)) ??
      emptiest(after) ??
      emptiest(open);
    const time = day && slots.find((slot) => !taken.get(day)?.has(slot));
    if (!day || !time) break;
    taken.get(day)?.add(time);
    load.set(day, (load.get(day) ?? 0) + 1);
    floor = day;
    draft.push({
      key: `${location.id}@${day}`,
      locationId: location.id,
      name: location.name,
      date: day,
      time,
    });
  }
  return draft.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}

/** The Plan write for one drafted visit, appended after the activities already there. */
export function draftActivity(
  stop: DraftStop,
  timeZone: string,
  title: string,
  position: number,
): NewActivity {
  return {
    title,
    activityType: 'SIGHTSEEING',
    scheduledDate: null,
    startsAt: zonedInstant(stop.date, stop.time, timeZone),
    endsAt: zonedInstant(stop.date, addHours(stop.time, VISIT_HOURS), timeZone),
    selectedLocationId: stop.locationId,
    position,
  };
}
