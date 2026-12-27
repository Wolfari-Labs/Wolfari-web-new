import { clockOf, minutesBetween, minutesOf } from '@/lib/clock';
import { activityDate, hasLocalTime, localTime, zonedInstant } from './itinerary-model';
import type { Activity, ActivityChange } from './plan-repository';

/** What the edit form shows: a trip day ('' for none) and wall-clock HH:mm ('' for none). */
export interface ScheduleFields {
  day: string;
  start: string;
  end: string;
  /** Elapsed minutes override the wall-clock end until that field is edited again. */
  duration?: string;
}

export function scheduleFields(
  activity: Activity,
  dates: string[],
  timeZone: string,
): ScheduleFields {
  const day = activityDate(activity, timeZone);
  return {
    day: day && dates.includes(day) ? day : '',
    start: activity.starts_at ? localTime(activity.starts_at, timeZone) : '',
    end: activity.ends_at ? localTime(activity.ends_at, timeZone) : '',
  };
}

export function beginEdit(activity: Activity, version: number, dates: string[], timeZone: string) {
  return {
    original: activity,
    version,
    title: activity.title,
    activityType: activity.activity_type,
    note: activity.description ?? '',
    placeId: activity.selected_location_id ?? '',
    fields: scheduleFields(activity, dates, timeZone),
  };
}

export type ActivityDraft = ReturnType<typeof beginEdit>;

/** Carries an open draft over to a newer Plan, unless this activity itself was changed meanwhile. */
export function advanceEdit(
  draft: ActivityDraft,
  activity: Activity,
  version: number,
  dates: string[],
  timeZone: string,
): ActivityDraft {
  const content = (item: Activity) =>
    JSON.stringify({ ...beginEdit(item, version, dates, timeZone), original: null });
  return content(draft.original) === content(activity)
    ? { ...draft, original: activity, version }
    : draft;
}

const nextDay = (date: string) =>
  new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);
const HOUR = 3_600_000;

/**
 * The instants of a timed slot. An end at or before the start is the next morning (an overnight
 * activity); without an end the slot lasts an hour, never past the trip's end.
 */
export function slot(fields: ScheduleFields, timeZone: string, tripEndsAt: string) {
  if (!fields.day || !fields.start) return null;
  const startsAt = zonedInstant(fields.day, fields.start, timeZone);
  const start = Date.parse(startsAt);
  if (fields.duration !== undefined) {
    const minutes = Number(fields.duration);
    const end = start + minutes * 60_000;
    if (!Number.isSafeInteger(minutes) || minutes <= 0 || !Number.isFinite(new Date(end).getTime()))
      return null;
    return { startsAt, endsAt: new Date(end).toISOString() };
  }
  if (fields.end) {
    let endsAt = zonedInstant(fields.day, fields.end, timeZone);
    if (Date.parse(endsAt) <= start)
      endsAt = zonedInstant(nextDay(fields.day), fields.end, timeZone);
    return { startsAt, endsAt };
  }
  const capped = Math.min(start + HOUR, Date.parse(tripEndsAt));
  return { startsAt, endsAt: new Date(capped > start ? capped : start + HOUR).toISOString() };
}

type Times = Omit<ScheduleFields, 'day'>;

/** Moves the start and keeps the length, like dragging an appointment on a calendar. */
export function moveStart<T extends Times>(fields: T, start: string): T {
  if (!start) return { ...fields, start: '', end: '', duration: undefined };
  if (!fields.start || !fields.end || fields.duration !== undefined) return { ...fields, start };
  return {
    ...fields,
    start,
    end: clockOf(minutesOf(start) + minutesBetween(fields.start, fields.end)),
  };
}

/** Writes out the hour an activity gets when only its start was chosen, ready to be changed. */
export function fillEnd(fields: ScheduleFields, timeZone: string, tripEndsAt: string) {
  const timed = !fields.end && fields.duration === undefined && slot(fields, timeZone, tripEndsAt);
  return timed ? { ...fields, end: localTime(timed.endsAt, timeZone) } : fields;
}

/** A skipped local clock must never be shifted to another time silently. */
export function validSlot(
  fields: ScheduleFields,
  timeZone: string,
  timed: ReturnType<typeof slot>,
  tripEndsAt: string,
  tripStartsAt?: string,
) {
  if (!timed) return !fields.start;
  const endDay = fields.end <= fields.start ? nextDay(fields.day) : fields.day;
  return (
    hasLocalTime(timed.startsAt, fields.day, fields.start, timeZone) &&
    (!tripStartsAt || Date.parse(timed.startsAt) >= Date.parse(tripStartsAt)) &&
    (fields.duration !== undefined ||
      !fields.end ||
      hasLocalTime(timed.endsAt, endDay, fields.end, timeZone)) &&
    Date.parse(timed.endsAt) > Date.parse(timed.startsAt) &&
    Date.parse(timed.endsAt) <= Date.parse(tripEndsAt)
  );
}

/**
 * The schedule part of an edit, only when the day or times were changed in the form. A timed
 * activity sends its two instants (the server clears the calendar date); a day-only one sends its
 * date and null instants; no day clears all three.
 */
export function scheduleChange(
  initial: ScheduleFields,
  fields: ScheduleFields,
  timeZone: string,
  tripEndsAt: string,
): ActivityChange {
  if (
    initial.day === fields.day &&
    initial.start === fields.start &&
    initial.end === fields.end &&
    initial.duration === fields.duration
  )
    return {};
  const timed = slot(fields, timeZone, tripEndsAt);
  if (timed) return timed;
  return { scheduledDate: fields.day || null, startsAt: null, endsAt: null };
}
