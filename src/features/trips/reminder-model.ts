import type { Plan } from '@/features/plan/plan-repository';
import type { Reminder } from './trips-repository';

/** The server keeps at most 50 waiting reminders per person and trip, up to a year ahead. */
export const MAX_PENDING_REMINDERS = 50;
const MAX_AHEAD = 366 * 86_400_000;

/** Something in the plan with a time to be reminded of: a timed activity or a packing deadline. */
export interface ReminderSource {
  type: Reminder['source_type'];
  id: string;
  label: string;
  /** When it starts (activity) or is due (packing): the latest a reminder may go off. */
  at: string;
}

/** Plan items a reminder can still be set for: not done yet and still ahead. */
export function reminderSources(plan: Plan | undefined, now = Date.now()): ReminderSource[] {
  if (!plan) return [];
  const ahead = (at: string | null): at is string => at !== null && Date.parse(at) > now;
  return [
    ...plan.activities
      .filter((item) => item.status === 'TODO' && ahead(item.starts_at))
      .map((item) => ({
        type: 'ACTIVITY' as const,
        id: item.id,
        label: item.title,
        at: item.starts_at as string,
      })),
    ...plan.packing_items
      .filter((item) => item.status === 'TODO' && ahead(item.due_at))
      .map((item) => ({
        type: 'PACKING' as const,
        id: item.id,
        label: item.name,
        at: item.due_at as string,
      })),
  ].sort((first, second) => Date.parse(first.at) - Date.parse(second.at));
}

/** The name of what a reminder points at, if it is still in the plan. */
export function sourceLabel(plan: Plan | undefined, reminder: Reminder) {
  if (!plan) return null;
  return reminder.source_type === 'ACTIVITY'
    ? (plan.activities.find((item) => item.id === reminder.source_id)?.title ?? null)
    : (plan.packing_items.find((item) => item.id === reminder.source_id)?.name ?? null);
}

/** Minutes before the item; 0 is "when it starts". */
export const LEADS = [0, 15, 60, 1440] as const;
export type Lead = (typeof LEADS)[number];

export function leadTime(at: string, lead: number) {
  return new Date(Date.parse(at) - lead * 60_000).toISOString();
}

/** True once `lead` minutes before the item has already gone by. */
export function leadIsPast(at: string, lead: number, now = Date.now()) {
  return Date.parse(leadTime(at, lead)) <= now;
}

/** Why a reminder time cannot be used, or null when the server would accept it. */
export function reminderTimeProblem(
  remindAt: string,
  sourceAt: string,
  now = Date.now(),
): 'past' | 'afterSource' | 'tooFar' | null {
  const at = Date.parse(remindAt);
  if (!Number.isFinite(at) || at <= now) return 'past';
  if (at > Date.parse(sourceAt)) return 'afterSource';
  if (at > now + MAX_AHEAD) return 'tooFar';
  return null;
}
