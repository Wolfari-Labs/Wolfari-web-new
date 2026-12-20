import { activityDate, byPosition, dayOrder, localTime, zonedInstant } from './itinerary-model';
import type { Activity, ActivityChange, Plan } from './plan-repository';

/** The whole Plan order (every activity id) once one day's activities take `day` as their order. */
export function withDayOrder(all: Activity[], day: Activity[]) {
  const ids = new Set(day.map((activity) => activity.id));
  const queue = day.map((activity) => activity.id);
  return [...all]
    .sort(byPosition)
    .map((activity) => (ids.has(activity.id) ? (queue.shift() ?? activity.id) : activity.id));
}

/** The Plan order after moving the activity at `index` of a day one place up (-1) or down (1). */
export function moveInDay(all: Activity[], day: Activity[], index: number, offset: -1 | 1) {
  const target = index + offset;
  const moving = day[index];
  const other = day[target];
  if (!moving || !other) return null;
  const next = [...day];
  next[index] = other;
  next[target] = moving;
  return withDayOrder(all, next);
}

/** The Plan order after dragging the activity at `from` of a day to `to` in the same day. */
export function dragInDay(all: Activity[], day: Activity[], from: number, to: number) {
  if (from === to || to < 0 || to >= day.length) return null;
  const moving = day[from];
  if (!moving) return null;
  const next = day.filter((_, index) => index !== from);
  next.splice(to, 0, moving);
  return withDayOrder(all, next);
}

/**
 * The change that moves an activity to another day. A timed one keeps its local start time and
 * its length; a day-only one just takes the new date.
 */
export function changeToDay(activity: Activity, date: string, timeZone: string): ActivityChange {
  if (!activity.starts_at) return { scheduledDate: date, startsAt: null, endsAt: null };
  const startsAt = zonedInstant(date, localTime(activity.starts_at, timeZone), timeZone);
  const length = activity.ends_at
    ? Date.parse(activity.ends_at) - Date.parse(activity.starts_at)
    : 0;
  return {
    startsAt,
    endsAt: activity.ends_at ? new Date(Date.parse(startsAt) + length).toISOString() : null,
  };
}

/** The server inserts into the whole Plan after removing the moved row. Locate
 * the nth persisted slot of this day, not the nth displayed (time-sorted) row.
 * A date and a single position then fit into one atomic PATCH. */
export function insertInDay(all: Activity[], day: Activity[], activity: Activity, index: number) {
  const ids = new Set(day.map((item) => item.id));
  const rest = all.filter((item) => item.id !== activity.id).sort(byPosition);
  const slots = rest.flatMap((item, at) => (ids.has(item.id) ? [at] : []));
  const last = slots.at(-1);
  const position = slots[Math.max(0, index)] ?? (last === undefined ? rest.length : last + 1);
  rest.splice(position, 0, activity);
  return rest.map((item) => item.id);
}

/** The only adjacent swap that would restore the exact stored order. In this
 * case no time is cleared by the server, so the display would snap back. */
export function fixedTimePair(day: Activity[]) {
  const saved = [...day].sort(byPosition);
  const different = day.flatMap((item, index) => (item.id !== saved[index]?.id ? [index] : []));
  const [left, right] = different;
  return different.length === 2 && left !== undefined && right === left + 1 ? left : null;
}

/** A saved order may already match the requested order although the displayed
 * timed rows look different. Simulate the server's reconciliation before writing. */
export function matchesDayPreview(day: Activity[], order: string[], cleared: Activity[]) {
  const ids = new Set(cleared.map((item) => item.id));
  const byId = new Map(day.map((item) => [item.id, item]));
  const after = order.flatMap((id, position) => {
    const item = byId.get(id);
    return item ? [{ ...item, position, starts_at: ids.has(id) ? null : item.starts_at }] : [];
  });
  return dayOrder(after).every((item, index) => item.id === after[index]?.id);
}

/** The Plan as it will read after a move, shown at once while the server saves it. */
export function previewMove(
  plan: Plan,
  move: {
    order?: string[];
    cleared?: Activity[];
    changed?: { id: string; change: ActivityChange };
  },
  timeZone: string,
): Plan {
  const position = new Map((move.order ?? []).map((id, index) => [id, index]));
  const cleared = new Set((move.cleared ?? []).map((activity) => activity.id));
  return {
    ...plan,
    activities: plan.activities.map((activity) => {
      let next = { ...activity, position: position.get(activity.id) ?? activity.position };
      if (cleared.has(activity.id))
        next = {
          ...next,
          scheduled_date: activityDate(activity, timeZone),
          starts_at: null,
          ends_at: null,
        };
      if (move.changed?.id === activity.id) {
        const { scheduledDate, startsAt, endsAt } = move.changed.change;
        next = {
          ...next,
          scheduled_date: startsAt ? null : (scheduledDate ?? next.scheduled_date),
          starts_at: startsAt === undefined ? next.starts_at : startsAt,
          ends_at: endsAt === undefined ? next.ends_at : endsAt,
        };
      }
      return next;
    }),
  };
}

/**
 * Activities whose times the server clears for a new order (API043). On each day whose relative
 * order changes it walks the new order and keeps start times that never go backwards; an activity
 * that starts before the last kept start loses both times and keeps its day. Day-only activities do
 * not reset the comparison, and other days keep every time.
 */
export function clearedTimes(all: Activity[], order: string[], timeZone: string) {
  const byId = new Map(all.map((activity) => [activity.id, activity]));
  const group = (ids: string[]) => {
    const days = new Map<string, string[]>();
    for (const id of ids) {
      const activity = byId.get(id);
      const day = activity ? activityDate(activity, timeZone) : null;
      if (day) days.set(day, [...(days.get(day) ?? []), id]);
    }
    return days;
  };
  const before = group([...all].sort(byPosition).map((activity) => activity.id));
  const cleared: Activity[] = [];
  for (const [day, ids] of group(order)) {
    if (ids.join() === (before.get(day) ?? []).join()) continue;
    let last = Number.NEGATIVE_INFINITY;
    for (const id of ids) {
      const activity = byId.get(id);
      if (!activity?.starts_at) continue;
      const start = Date.parse(activity.starts_at);
      if (start < last) cleared.push(activity);
      else last = start;
    }
  }
  return cleared;
}
