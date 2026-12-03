import { activityDate, localTime, zonedInstant } from './itinerary-model';
import type { Activity, ActivityChange } from './plan-repository';

/** What the edit form shows: a trip day ('' for none) and wall-clock HH:mm ('' for none). */
export interface ScheduleFields {
  day: string;
  start: string;
  end: string;
}

export function scheduleFields(activity: Activity, dates: string[], timeZone: string) {
  const day = activityDate(activity, timeZone);
  return {
    day: day && dates.includes(day) ? day : '',
    start: activity.starts_at ? localTime(activity.starts_at, timeZone) : '',
    end: activity.ends_at ? localTime(activity.ends_at, timeZone) : '',
  };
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
  if (fields.end) {
    let endsAt = zonedInstant(fields.day, fields.end, timeZone);
    if (Date.parse(endsAt) <= start)
      endsAt = zonedInstant(nextDay(fields.day), fields.end, timeZone);
    return { startsAt, endsAt };
  }
  const capped = Math.min(start + HOUR, Date.parse(tripEndsAt));
  return { startsAt, endsAt: new Date(capped > start ? capped : start + HOUR).toISOString() };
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
  if (initial.day === fields.day && initial.start === fields.start && initial.end === fields.end)
    return {};
  const timed = slot(fields, timeZone, tripEndsAt);
  if (timed) return timed;
  return { scheduledDate: fields.day || null, startsAt: null, endsAt: null };
}
