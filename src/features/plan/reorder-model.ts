import { activityDate, byPosition, dayOrder } from './itinerary-model';
import type { Activity } from './plan-repository';

/** The whole Plan order (every activity id) once one day's activities take `day` as their order. */
export function withDayOrder(all: Activity[], day: Activity[]) {
  const ids = new Set(day.map((activity) => activity.id));
  const queue = day.map((activity) => activity.id);
  return [...all]
    .sort(byPosition)
    .map((activity) => (ids.has(activity.id) ? (queue.shift() ?? activity.id) : activity.id));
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
