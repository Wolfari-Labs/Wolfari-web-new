import { activityDate, byPosition, localDate, type Stop } from '../itinerary-model';
import type { Activity, Plan } from '../plan-repository';
import type { PlannedBreak, Proposal, ProposedDay, VisitReason } from './planner-types';
import { cautionOf, CAUTIONS, leftOutReason, reasonsOf, type Caution } from './reasons';

export interface VisitRow {
  kind: 'visit';
  id: string;
  title: string;
  stop: Stop | undefined;
  /** The activity it already is; absent for a place that joins the plan. */
  activity: Activity | undefined;
  start: string;
  end: string;
  travel: { minutes: number; km: number } | null;
  /** Free minutes before this visit, after getting there. */
  spare: number;
  reasons: VisitReason[];
  open: { start: string; end: string } | null;
}
export interface BreakRow {
  kind: 'break';
  id: string;
  meal: PlannedBreak['kind'];
  start: string;
  end: string;
}
export type Row = VisitRow | BreakRow;

export interface PlannedDay {
  date: string;
  rows: Row[];
  visits: VisitRow[];
  areas: string[];
  travelMinutes: number;
  /** False: the server could not improve this day, so using the plan leaves it as it is. */
  changes: boolean;
  cautions: { kind: Caution; names: string[] }[];
}
export interface LeftOut {
  id: string;
  title: string;
  stop: Stop | undefined;
  activity: Activity | undefined;
  reason: string;
}

const minutesBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 60_000);

function lookup(plan: Plan, stops: Stop[]) {
  const activities = new Map(plan.activities.map((item) => [item.id, item]));
  const byLocation = new Map(stops.map((stop) => [stop.location.id, stop]));
  const stopOf = (activity: Activity | undefined) =>
    byLocation.get(activity?.selected_location_id ?? '');
  return { activities, byLocation, stopOf };
}

function dayOf(
  day: ProposedDay,
  proposal: Proposal,
  plan: Plan,
  stops: Stop[],
  timeZone: string,
): PlannedDay {
  const { activities, byLocation, stopOf } = lookup(plan, stops);
  const changes = proposal.apply_groups.some((group) => group.dates.includes(day.scheduled_date));
  const visits: VisitRow[] = [];
  /** An activity that keeps the time it has now. */
  const keep = (activity: Activity | undefined, reasons: VisitReason[]) => {
    if (!activity?.starts_at || !activity.ends_at) return;
    if (localDate(activity.starts_at, timeZone) !== day.scheduled_date) return;
    visits.push({
      kind: 'visit',
      id: activity.id,
      title: activity.title,
      stop: stopOf(activity),
      activity,
      start: activity.starts_at,
      end: activity.ends_at,
      travel: null,
      spare: 0,
      reasons,
      open: null,
    });
  };
  // Using the plan would leave this day alone, so show what is there and not what might have been.
  if (!changes) plan.activities.forEach((activity) => keep(activity, []));
  for (const outcome of changes ? day.outcomes : []) {
    if (outcome.status === 'UNPLACED') continue;
    const activity = 'activity_id' in outcome ? activities.get(outcome.activity_id) : undefined;
    const stop =
      'activity_id' in outcome ? stopOf(activity) : byLocation.get(outcome.selected_location_id);
    visits.push({
      kind: 'visit',
      id: 'activity_id' in outcome ? outcome.activity_id : outcome.candidate_visit_id,
      title: activity?.title ?? stop?.location.name ?? '',
      stop,
      activity,
      start: outcome.timing.starts_at,
      end: outcome.timing.ends_at,
      travel: outcome.explanation?.travel_from_previous ?? null,
      spare: 0,
      reasons: reasonsOf(outcome.explanation),
      open: outcome.explanation?.open ?? null,
    });
  }
  // What the group does that day anyway, such as a night train that began the day before.
  if (changes) day.scope_of_check.context_ids.forEach((id) => keep(activities.get(id), ['FIXED']));
  const breaks = (changes ? (day.breaks ?? []) : []).map((item): BreakRow => ({
    kind: 'break',
    id: item.kind + item.starts_at,
    meal: item.kind,
    start: item.starts_at,
    end: item.ends_at,
  }));
  const rows = [...visits, ...breaks].sort(
    (one, other) => Date.parse(one.start) - Date.parse(other.start),
  );
  rows.forEach((row, index) => {
    const above = rows[index - 1];
    if (row.kind === 'visit' && above)
      row.spare = minutesBetween(above.end, row.start) - (row.travel?.minutes ?? 0);
  });

  const names = new Map(visits.map((row) => [row.id, row.title]));
  const cautions = new Map<Caution, Set<string>>();
  for (const note of [...day.warnings, ...day.unchecked_constraints]) {
    const kind = cautionOf(note.reason);
    const about = note.occurrence_ids.flatMap((id) => names.get(id) ?? []);
    if (!kind || !about.length) continue;
    cautions.set(kind, new Set([...(cautions.get(kind) ?? []), ...about]));
  }
  const summary = proposal.summary.days.find((item) => item.date === day.scheduled_date);
  return {
    date: day.scheduled_date,
    rows,
    visits: rows.filter((row) => row.kind === 'visit'),
    areas: summary?.areas ?? [],
    travelMinutes: changes ? (summary?.travel_minutes ?? 0) : 0,
    changes,
    cautions: CAUTIONS.flatMap((kind) => {
      const about = cautions.get(kind);
      return about ? [{ kind, names: [...about] }] : [];
    }),
  };
}

export const plannedDays = (proposal: Proposal, plan: Plan, stops: Stop[], timeZone: string) =>
  [...proposal.day_results]
    .sort((one, other) => one.scheduled_date.localeCompare(other.scheduled_date))
    .map((day) => dayOf(day, proposal, plan, stops, timeZone));

/** Every place and activity without a time in this plan, each once, with why. */
export function leftOut(proposal: Proposal, plan: Plan, stops: Stop[]): LeftOut[] {
  const { activities, byLocation, stopOf } = lookup(plan, stops);
  const found = new Map<string, LeftOut>();
  const add = (locationId: string | undefined, activityId: string | undefined, reason: string) => {
    const id = activityId ?? locationId;
    const activity = activities.get(activityId ?? '');
    const stop = activity ? stopOf(activity) : byLocation.get(locationId ?? '');
    const title = activity?.title ?? stop?.location.name;
    if (id && title && !found.has(id)) found.set(id, { id, title, stop, activity, reason });
  };
  for (const item of proposal.summary.unassigned)
    add(item.selected_location_id, item.activity_id, item.reason);
  for (const day of proposal.day_results)
    for (const outcome of day.outcomes)
      if (outcome.status === 'UNPLACED')
        if ('activity_id' in outcome) add(undefined, outcome.activity_id, outcome.reason);
        else add(outcome.selected_location_id, undefined, outcome.reason);
  // Things one tap can fix come first.
  const rank = (item: LeftOut) => (leftOutReason(item.reason)[1] === 'schedule' ? 1 : 0);
  return [...found.values()].sort((one, other) => rank(one) - rank(other));
}

export interface Benefits {
  /** Minutes less on the road. */
  travel: number;
  /** Overlaps and journeys that were too tight. */
  clashes: number;
  /** Places that would have been closed on arrival. */
  closed: number;
  /** Days with a real lunch: a free hour or a place to eat at noon. */
  lunches: number;
}
/**
 * Only what really gets better: a figure that does not improve is zero and stays unsaid. Fewer
 * stops also mean less driving, so that is a saving only when both sides visit the same places.
 */
export function benefitsOf(proposal: Proposal, days: PlannedDay[], timeZone: string): Benefits {
  const { before, after, comparable } = proposal.summary;
  const less = (one: number, other: number) => Math.max(0, Math.round(one - other));
  const hour = (instant: string) =>
    Number(
      new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(
        new Date(instant),
      ),
    );
  return {
    travel: comparable ? less(before.travel_minutes, after.travel_minutes) : 0,
    clashes: less(before.overlaps + before.tight_transfers, after.overlaps + after.tight_transfers),
    closed: less(before.closed_visits, after.closed_visits),
    lunches: days.filter(({ rows }) =>
      rows.some((row) =>
        row.kind === 'break'
          ? row.meal === 'LUNCH'
          : row.reasons.includes('MEAL_TIME') && hour(row.start) >= 10 && hour(row.start) < 14,
      ),
    ).length,
  };
}

/** Stops of one day for the map: as suggested, or as the group would have gone. */
export function routeOf(
  day: PlannedDay,
  side: 'before' | 'after',
  proposal: Proposal,
  plan: Plan,
  timeZone: string,
): { selected_location_id: string | null }[] {
  const suggested = day.visits.map((row) => ({
    selected_location_id: row.stop?.location.id ?? null,
  }));
  if (side === 'after') return suggested;
  if (proposal.summary.baseline === 'CURRENT_PLAN')
    return plan.activities
      .filter((activity) => activityDate(activity, timeZone) === day.date)
      .sort(byPosition);
  const order = new Map(plan.selected_locations.map((place, index) => [place.id, index]));
  const at = (id: string | null) => order.get(id ?? '') ?? Infinity;
  return [...suggested].sort(
    (one, other) => at(one.selected_location_id) - at(other.selected_location_id),
  );
}
