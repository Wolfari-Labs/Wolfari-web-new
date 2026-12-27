import type { Trip } from '@/features/trips/trips-repository';
import { activityDate, localDate, localTime, type Stop } from '../itinerary-model';
import { ROUTE_MODES, type Activity, type Plan, type RouteMode } from '../plan-repository';
import { activityArt } from '../sky-model';
import { PACES, type Pace, type PlanRequest } from './planner-types';

/** What the group chose, kept as differences from the defaults so a new place joins by itself. */
export interface Choices {
  /** Null: every day that is not over. */
  dates: string[] | null;
  /** Saved places to leave out this time. */
  skipped: string[];
  pace: Pace;
  start: string;
  end: string;
  meals: boolean;
  /** Undefined: the saved place to stay, when there is one. Null: none. */
  base?: string | null;
  /** Timed activities whose lock was changed by hand. */
  locks: Record<string, boolean>;
  mode: RouteMode;
}

export const DEFAULTS: Choices = {
  dates: null,
  skipped: [],
  pace: 'BALANCED',
  start: '08:00',
  end: '22:00',
  meals: true,
  locks: {},
  mode: 'DRIVING',
};

const clock = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const texts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

const slot = (tripId: string, userId: string) => `wolfari.planner.${userId}.${tripId}`;

/** Closing the panel, or the tab reloading, must not cost anybody their choices. */
export function savedChoices(tripId: string, userId: string): Choices {
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(slot(tripId, userId)) ?? 'null',
    ) as Partial<Choices> | null;
    if (!saved || typeof saved !== 'object') return DEFAULTS;
    return {
      dates: texts(saved.dates) ? saved.dates : null,
      skipped: texts(saved.skipped) ? saved.skipped : [],
      pace: PACES.find((pace) => pace === saved.pace) ?? DEFAULTS.pace,
      start: clock(saved.start) ? saved.start : DEFAULTS.start,
      end: clock(saved.end) ? saved.end : DEFAULTS.end,
      meals: saved.meals !== false,
      ...(saved.base === null || typeof saved.base === 'string' ? { base: saved.base } : {}),
      locks:
        saved.locks && typeof saved.locks === 'object'
          ? Object.fromEntries(
              Object.entries(saved.locks).filter(([, locked]) => typeof locked === 'boolean'),
            )
          : {},
      mode: ROUTE_MODES.find((mode) => mode === saved.mode) ?? DEFAULTS.mode,
    };
  } catch {
    return DEFAULTS;
  }
}

export function keepChoices(tripId: string, userId: string, choices: Choices) {
  try {
    sessionStorage.setItem(slot(tripId, userId), JSON.stringify(choices));
  } catch {
    // Private windows may refuse storage; the open page still has them.
  }
}

/** Days that can still be planned. */
export const openDates = (dates: string[], timeZone: string, now = new Date()) =>
  dates.filter((date) => date >= localDate(now, timeZone));

const STAY = 'accommodation';
const isStay = ({ location }: Stop) => location.category === STAY;
/** Getting there and sleeping: the server never moves these, whatever it is asked. */
const LOGISTICS = new Set([
  ...['STAY', 'HOTEL', 'ACCOMMODATION', 'CHECK_IN', 'CHECK_OUT'],
  ...['FLIGHT', 'TRANSPORT', 'TRANSFER', 'TRANSIT', 'TRAVEL'],
]);
/** Booked, or a hotel or a flight only by its name: best kept, but the group may know better. */
const BOOKED =
  /(^|[^\p{L}])(đặt (bàn|chỗ|vé|lịch)|đã đặt|booked|booking|reserved|reservation)(?=$|[^\p{L}])/u;
const startsLocked = (activity: Activity) =>
  ['hotel', 'car'].includes(activityArt(activity)) ||
  BOOKED.test(activity.title.normalize('NFC').toLowerCase());

/** The server leaves these alone too: under way, not on the map, or outside the day's hours. */
function neverMoves(
  activity: Activity,
  stop: Stop | undefined,
  choices: Choices,
  zone: string,
  now: Date,
) {
  if (LOGISTICS.has(activity.activity_type.trim().toUpperCase())) return true;
  if (!stop?.coordinate || [STAY, 'transport_hub'].includes(stop.location.category ?? ''))
    return true;
  const { starts_at: start, ends_at: end } = activity;
  if (!start || !end) return false;
  if (Date.parse(start) <= now.getTime()) return true;
  const sameDay = localDate(start, zone) === localDate(end, zone);
  return !sameDay || localTime(start, zone) < choices.start || localTime(end, zone) > choices.end;
}

export interface TimedActivity {
  activity: Activity;
  locked: boolean;
  /** Not up to the group: it stays whatever they choose. */
  always: boolean;
}
/** Everything the setup screen shows and the request needs, worked out from the plan. */
export interface Scope {
  /** Days that can be picked, and those picked. */
  open: string[];
  dates: string[];
  /** Saved places without an activity, and those picked. */
  places: Stop[];
  chosen: Stop[];
  /** Activities on the picked days or without a day, that are not done. */
  activities: Activity[];
  timed: TimedActivity[];
  /** What can be the base: places to stay first, then the others that are on the map. */
  stays: Stop[];
  base: string | null;
}

export function scopeOf(
  choices: Choices,
  plan: Plan,
  trip: Pick<Trip, 'timezone'>,
  stops: Stop[],
  dates: string[],
  now = new Date(),
): Scope {
  const open = openDates(dates, trip.timezone, now);
  const picked = choices.dates?.filter((date) => open.includes(date)) ?? [];
  const days = picked.length ? picked : open;
  const byId = new Map(stops.map((stop) => [stop.location.id, stop]));
  const located = stops.filter((stop) => stop.coordinate);
  const hotels = located.filter(isStay);
  const wanted =
    choices.base === undefined && hotels.length === 1 ? hotels[0] : byId.get(choices.base ?? '');
  const base = wanted?.coordinate ? wanted.location.id : null;
  const places = stops.filter(
    (stop) => !stop.activities.length && !isStay(stop) && stop.location.id !== base,
  );
  const activities = plan.activities.filter((activity) => {
    const date = activityDate(activity, trip.timezone);
    return activity.status !== 'COMPLETED' && (!date || days.includes(date));
  });
  return {
    open,
    dates: days,
    places,
    chosen: places.filter((stop) => !choices.skipped.includes(stop.location.id)),
    activities,
    timed: activities
      .filter((activity) => activity.starts_at)
      .map((activity) => {
        const stop = byId.get(activity.selected_location_id ?? '');
        const always = neverMoves(activity, stop, choices, trip.timezone, now);
        return {
          activity,
          always,
          locked: always || (choices.locks[activity.id] ?? startsLocked(activity)),
        };
      }),
    stays: [...located].sort((one, other) => Number(isStay(other)) - Number(isStay(one))),
    base,
  };
}

/** Places that fill one day at each pace: when highlights are worth offering. */
const FULL_DAY: Record<Pace, number> = { RELAXED: 3, BALANCED: 5, PACKED: 7 };
/** How many more places the picked days could take. */
export const roomLeft = (choices: Choices, scope: Scope) =>
  Math.max(
    0,
    FULL_DAY[choices.pace] * scope.dates.length - scope.chosen.length - scope.activities.length,
  );

export function planRequest(choices: Choices, scope: Scope, version: number): PlanRequest {
  return {
    expected_plan_version: version,
    travel_mode: choices.mode,
    auto: {
      dates: scope.dates,
      selected_location_ids: scope.chosen.map((stop) => stop.location.id),
      locked_activity_ids: scope.timed
        .filter(({ locked }) => locked)
        .map(({ activity }) => activity.id),
      day_start: choices.start,
      day_end: choices.end,
      pace: choices.pace,
      meal_breaks: choices.meals,
      base_location_id: scope.base,
    },
  };
}
