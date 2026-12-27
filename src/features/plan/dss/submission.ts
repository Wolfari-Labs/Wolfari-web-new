import { newIdempotencyKey } from '@/lib/api/client';
import { ROUTE_MODES, type RouteMode } from '../plan-repository';
import type { Proposal } from './planner-types';

/** One "use this plan". It keeps its key, so sending it again can never add things twice. */
export interface Submission {
  id: string;
  version: number;
  itemIds: string[];
  key: string;
  mode: RouteMode;
  /** The day to open afterwards, and how many places joined the plan; 0 when it was made again. */
  day: string;
  count: number;
}

export const submissionOf = (proposal: Proposal, day: string): Submission => ({
  id: proposal.id,
  version: proposal.input_plan_version,
  itemIds: proposal.apply_groups.map((group) => group.item_id),
  key: newIdempotencyKey(),
  mode: proposal.scope.travel_mode,
  day,
  count: proposal.summary.baseline === 'CURRENT_PLAN' ? 0 : proposal.summary.scheduled,
});

const slot = (tripId: string, userId: string) => `wolfari.planner.use.${userId}.${tripId}`;

/** An answer that never came (a reload, a tunnel) can still be asked for later. */
export function unfinished(tripId: string, userId: string): Submission | null {
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(slot(tripId, userId)) ?? 'null',
    ) as Submission | null;
    return saved &&
      [saved.id, saved.key, saved.day].every((value) => typeof value === 'string') &&
      Number.isInteger(saved.version) &&
      Number.isInteger(saved.count) &&
      Array.isArray(saved.itemIds) &&
      saved.itemIds.length > 0 &&
      ROUTE_MODES.includes(saved.mode)
      ? saved
      : null;
  } catch {
    return null;
  }
}

export function keepSubmission(tripId: string, userId: string, submission: Submission | null) {
  try {
    if (submission) sessionStorage.setItem(slot(tripId, userId), JSON.stringify(submission));
    else sessionStorage.removeItem(slot(tripId, userId));
  } catch {
    // The open page still remembers it.
  }
}
