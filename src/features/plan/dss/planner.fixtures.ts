import type { Stop } from '../itinerary-model';
import type { Activity, Location, Plan } from '../plan-repository';
import type { PlanSummary, Proposal, ProposedDay, VisitExplanation } from './planner-types';

/** Small, contract-shaped plans for the planner's tests: Friday 8 to Sunday 10 January 2027. */
export const ZONE = 'Asia/Ho_Chi_Minh';
export const DATES: [string, string, string] = ['2027-01-08', '2027-01-09', '2027-01-10'];
export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const at = (clock: string, date = DATES[0]) =>
  new Date(`${date}T${clock}:00+07:00`).toISOString();

export function location(n: number, name: string, patch: Partial<Location> = {}): Location {
  return {
    id: uuid(n),
    trip_id: uuid(900),
    name,
    address: null,
    latitude: '16.06',
    longitude: String(108.2 + n / 1000),
    source: 'PROVIDER',
    provider: null,
    provider_place_id: null,
    fetched_at: null,
    opening_hours: null,
    metadata: {},
    plan_version: 3,
    ...patch,
  };
}
export function activity(n: number, title: string, patch: Partial<Activity> = {}): Activity {
  return {
    id: uuid(n),
    trip_id: uuid(900),
    title,
    activity_type: 'SIGHTSEEING',
    description: null,
    public_description: null,
    position: n,
    source: 'MANUAL',
    status: 'TODO',
    plan_version: 3,
    starts_at: null,
    ends_at: null,
    scheduled_date: null,
    selected_location_id: null,
    completed_at: null,
    completed_by_user_id: null,
    created_by_user_id: uuid(901),
    ...patch,
  };
}
export function planOf(selected_locations: Location[], activities: Activity[] = []): Plan {
  return {
    trip_id: uuid(900),
    plan_version: 3,
    export_revision: 3,
    activities,
    selected_locations,
    packing_items: [],
    dress_codes: [],
    permissions: { can_read: true, can_edit: true, can_complete: true },
    capabilities: { dress_codes_write: true, locations_write: true, packing_write: true },
  };
}
export const trip = { timezone: ZONE };

type Outcome = ProposedDay['outcomes'][number];
const explain = (patch: Partial<VisitExplanation> = {}): VisitExplanation => ({
  reasons: [],
  travel_from_previous: null,
  open: null,
  ...patch,
});
const timing = (from: string, to: string, date: string) => ({
  starts_at: at(from, date),
  ends_at: at(to, date),
  duration_minutes: (Date.parse(at(to, date)) - Date.parse(at(from, date))) / 60_000,
  duration_origin: 'POI_ESTIMATE' as const,
  duration_policy_version: null,
});
/** A saved place that gets a time. */
export const visit = (
  n: number,
  place: string,
  from: string,
  to: string,
  why: Partial<VisitExplanation> = {},
  date = DATES[0],
): Outcome => ({
  candidate_visit_id: uuid(n),
  occurrence_key: 'auto:' + place,
  selected_location_id: place,
  status: 'SCHEDULED_CONDITIONAL',
  timing: timing(from, to, date),
  explanation: explain(why),
});
/** An activity of the plan that gets, or keeps, a time. */
export const move = (
  id: string,
  from: string,
  to: string,
  why: Partial<VisitExplanation> = {},
  status: 'SCHEDULED_CONDITIONAL' | 'RETAINED_FIXED' = 'SCHEDULED_CONDITIONAL',
): Outcome => ({
  activity_id: id,
  status,
  timing: timing(from, to, DATES[0]),
  explanation: explain(why),
});

const idOf = (outcome: Outcome) =>
  'activity_id' in outcome ? outcome.activity_id : outcome.candidate_visit_id;
export function day(
  outcomes: Outcome[],
  patch: Partial<ProposedDay> = {},
  date = DATES[0],
): ProposedDay {
  const ids = outcomes.map(idOf);
  const unplaced = outcomes.filter((outcome) => outcome.status === 'UNPLACED').length;
  const assessment = {
    completeness: unplaced ? ('PARTIAL' as const) : ('COMPLETE' as const),
    feasibility: 'FEASIBLE' as const,
    scheduled: ids.length - unplaced,
    retained_fixed: 0,
    unplaced,
  };
  return {
    scheduled_date: date,
    scope_of_check: { requested_ids: ids, context_ids: [] },
    outcomes,
    ordered_occurrence_ids: ids,
    counts: {
      requested: ids.length,
      scheduled_checked: 0,
      scheduled_conditional: ids.length - unplaced,
      retained_fixed: 0,
      unplaced,
    },
    proposal_assessment: assessment,
    resulting_plan_assessment: assessment,
    warnings: [],
    assumptions: [],
    unchecked_constraints: [],
    breaks: [],
    travel: { minutes: 20, km: 8 },
    ...patch,
  };
}

const quality = (patch: Partial<PlanSummary['before']> = {}): PlanSummary['before'] => ({
  travel_minutes: 0,
  travel_km: 0,
  closed_visits: 0,
  tight_transfers: 0,
  overlaps: 0,
  ...patch,
});
export function proposal(
  days: ProposedDay[],
  summary: Partial<Omit<PlanSummary, 'before' | 'after'>> & {
    before?: Partial<PlanSummary['before']>;
    after?: Partial<PlanSummary['after']>;
  } = {},
  patch: Partial<Proposal> = {},
): Proposal {
  const { before, after, ...rest } = summary;
  const scheduled = days.reduce(
    (sum, item) => sum + item.outcomes.filter((outcome) => outcome.status !== 'UNPLACED').length,
    0,
  );
  const assessment = {
    completeness: 'COMPLETE' as const,
    feasibility: 'FEASIBLE' as const,
    scheduled,
    retained_fixed: 0,
    unplaced: 0,
  };
  return {
    id: uuid(800),
    recommendation_id: uuid(800),
    trip_id: uuid(900),
    type: 'ROUTE_ORDER',
    status: 'PREVIEWED',
    can_apply: true,
    can_undo: false,
    applicable: true,
    base_plan_version: 3,
    input_plan_version: 3,
    applied_plan_version: null,
    generated_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 1_800_000).toISOString(),
    input_hash: 'input',
    evidence_hash: 'evidence',
    scope: {
      expected_plan_version: 3,
      travel_mode: 'DRIVING',
      apply_mode: 'ORDER_AND_TIME',
      meal_breaks: true,
      days: days.map((item) => ({
        scheduled_date: item.scheduled_date,
        requested: item.outcomes.map((outcome) =>
          'activity_id' in outcome
            ? { activity_id: outcome.activity_id }
            : {
                intent: 'CREATE_ACTIVITY' as const,
                occurrence_key: outcome.occurrence_key,
                selected_location_id: outcome.selected_location_id,
              },
        ),
        available_windows: [
          {
            starts_at: at('08:00', item.scheduled_date),
            ends_at: at('22:00', item.scheduled_date),
          },
        ],
        movable_activity_ids: [],
      })),
    },
    counts: {
      requested: scheduled,
      scheduled_checked: 0,
      scheduled_conditional: scheduled,
      retained_fixed: 0,
      unplaced: 0,
    },
    proposal_assessment: assessment,
    resulting_plan_assessment: assessment,
    search_stop_reason: 'SEARCH_COMPLETED',
    provider_evidence: [],
    versions: {
      algorithm: 'v1',
      policy: 'v1',
      config: 'v1',
      catalog: 'v1',
      enrichment: 'v1',
      graph: null,
      profile: null,
    },
    day_results: days,
    apply_groups: days.map((item, index) => ({
      item_id: String(index + 1).repeat(24),
      dates: [item.scheduled_date],
      before_order: [],
      resulting_order: item.ordered_occurrence_ids,
      operations: [{ type: 'REORDER' as const, activity_ids: item.ordered_occurrence_ids }],
    })),
    summary: {
      baseline: 'SAVED_ORDER',
      comparable: true,
      before: quality(before),
      after: quality(after),
      scheduled,
      requested: scheduled,
      days: days.map((item) => ({
        date: item.scheduled_date,
        visits: item.outcomes.length,
        areas: ['Sơn Trà'],
        starts_at: null,
        ends_at: null,
        travel_minutes: 20,
        travel_km: 8,
      })),
      unassigned: [],
      ...rest,
    },
    ...patch,
  };
}
export const titles = (stops: Stop[]) => stops.map((stop) => stop.location.name);
