import { activityDate, byPosition, dayOrder, localDate } from '../itinerary-model';
import type { Activity, ActivityChange, NewActivity, Plan, RouteMode } from '../plan-repository';
import { applyShifts, type Shift } from '../schedule-model';
import type { Operation, ValidationRequest } from './api';

export type Draft =
  | { kind: 'edit'; activity: Activity; change: ActivityChange }
  | { kind: 'create'; input: NewActivity }
  /** One activity moved to `day` and the ones it pushed back, saved one after another. */
  | { kind: 'shift'; shifts: Shift[]; day: string }
  | { kind: 'order'; order: string[]; day: string | null };
/** `skip`: the change touches no time, or leaves too little to compare with the rest of the day. */
export type Review = { skip: true } | { request: ValidationRequest };
const SKIP: Review = { skip: true };

export function draftReview(
  draft: Draft,
  plan: Plan,
  timeZone: string,
  mode: RouteMode | undefined,
  candidateId: string,
): Review {
  const request = (days: (string | null)[], operations: Operation[]): Review => ({
    request: {
      dates: [...new Set(days.filter((d): d is string => Boolean(d)))].sort(),
      expected_plan_version: plan.plan_version,
      ...(mode ? { travel_mode: mode } : {}),
      page_size: 200,
      proposed_changes: operations,
    },
  });
  switch (draft.kind) {
    case 'edit': {
      const { activity, change } = draft;
      if (
        change.selectedLocationId !== undefined &&
        change.selectedLocationId !== activity.selected_location_id
      )
        return SKIP;
      if (
        change.startsAt === undefined &&
        change.endsAt === undefined &&
        change.scheduledDate === undefined &&
        change.position === undefined
      )
        return SKIP;
      if (!change.startsAt || !change.endsAt) return SKIP;
      const target = localDate(change.startsAt, timeZone);
      const order: Operation[] = [];
      if (change.position !== undefined) {
        // PATCH inserts at a trip-wide index. The draft only reorders this day's slots.
        const rows = plan.activities.filter((a) => a.id !== activity.id).sort(byPosition);
        rows.splice(change.position, 0, activity);
        order.push({
          type: 'REORDER',
          activity_ids: rows
            .filter((a) => a.id === activity.id || activityDate(a, timeZone) === target)
            .map((a) => a.id),
        });
      }
      return request(
        [activityDate(activity, timeZone), target],
        [
          {
            type: 'SET_TIME',
            activity_id: activity.id,
            starts_at: change.startsAt,
            ends_at: change.endsAt,
          },
          ...order,
        ],
      );
    }
    case 'shift': {
      const byId = new Map(plan.activities.map((a) => [a.id, a]));
      const times: Operation[] = [];
      for (const { id, change } of draft.shifts) {
        if (change.startsAt === undefined) continue;
        if (!change.startsAt || !change.endsAt) return SKIP;
        times.push({
          type: 'SET_TIME',
          activity_id: id,
          starts_at: change.startsAt,
          ends_at: change.endsAt,
        });
      }
      const after = applyShifts(plan.activities, draft.shifts).filter(
        (a) => activityDate(a, timeZone) === draft.day,
      );
      return request(
        [
          draft.day,
          ...draft.shifts.map(({ id }) => {
            const activity = byId.get(id);
            return activity ? activityDate(activity, timeZone) : null;
          }),
        ],
        draft.shifts.some(({ change }) => change.position !== undefined)
          ? [...times, { type: 'REORDER', activity_ids: dayOrder(after).map((a) => a.id) }]
          : times,
      );
    }
    case 'create': {
      const { startsAt, endsAt, selectedLocationId } = draft.input;
      if (!startsAt || !endsAt || !selectedLocationId) return SKIP;
      const day = localDate(startsAt, timeZone);
      return request(
        [day],
        [
          {
            type: 'CREATE_ACTIVITY',
            candidate_visit_id: candidateId,
            selected_location_id: selectedLocationId,
            scheduled_date: day,
            duration_minutes: (Date.parse(endsAt) - Date.parse(startsAt)) / 60000,
          },
          { type: 'SET_TIME', activity_id: candidateId, starts_at: startsAt, ends_at: endsAt },
        ],
      );
    }
    case 'order': {
      if (!draft.day) return SKIP;
      const ids = new Set(
        plan.activities.filter((a) => activityDate(a, timeZone) === draft.day).map((a) => a.id),
      );
      return request(
        [draft.day],
        [{ type: 'REORDER', activity_ids: draft.order.filter((id) => ids.has(id)) }],
      );
    }
  }
}
