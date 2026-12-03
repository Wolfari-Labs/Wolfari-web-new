import { activityDate, byPosition } from './itinerary-model';
import type { Activity } from './plan-repository';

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
