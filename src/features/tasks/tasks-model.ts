import type { TripTask } from './tasks-repository';

/** Open tasks first, the soonest due on top; undated ones after, then the rest by age. */
export function sortTasks(tasks: TripTask[]) {
  return [...tasks].sort(
    (a, b) =>
      Number(a.done) - Number(b.done) ||
      (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') ||
      a.created_at.localeCompare(b.created_at),
  );
}
