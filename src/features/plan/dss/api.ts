import { ApiError, apiRequest, type RequestOptions } from '@/lib/api/client';
import type { components as Recommendations } from '@/lib/api/generated/recommendations';
import type { components as Travel } from '@/lib/api/generated/travel-dss';
import { config } from '@/lib/config';
import {
  PACES,
  type Highlight,
  type PlanRequest,
  type PlanSummary,
  type Proposal,
  type ProposedDay,
} from './planner-types';

type Schema = Travel['schemas'];
export type Page = Schema['Page'];
/** One page is enough: a day's worth of clashes, not a report to leaf through. */
export type ValidationRequest = Extract<Schema['ValidationRequest'], { dates: string[] }>;
export type Operation = Schema['Operation'];
type Receipt = Recommendations['schemas']['RouteOrderRecommendation'];

const text = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
const uuid = (id: string) =>
  typeof id === 'string' &&
  /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(id);
const item = (id: string) => typeof id === 'string' && /^[\da-f]{24}$/.test(id);
const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
const revision = (n: number) => count(n) && n > 0 && n <= 2147483647;
const instant = (s: string) =>
  typeof s === 'string' && Number.isFinite(Date.parse(s)) && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(s);
const date = (s: string) =>
  typeof s === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().startsWith(s);
const mode = (s: string) => ['DRIVING', 'CYCLING', 'WALKING'].includes(s);
function unique(values: readonly string[], valid = uuid) {
  return Array.isArray(values) && values.every(valid) && new Set(values).size === values.length;
}
function sameIds(a: readonly string[], b: readonly string[]) {
  const ids = new Set(a);
  return (
    ids.size === a.length &&
    a.length === b.length &&
    new Set(b).size === b.length &&
    b.every((id) => ids.has(id))
  );
}

const validSpan = (span: { starts_at: string; ends_at: string }) =>
  instant(span.starts_at) &&
  instant(span.ends_at) &&
  Date.parse(span.ends_at) > Date.parse(span.starts_at);

function validOperation(op: Operation) {
  switch (op.type) {
    case 'REORDER':
      return unique(op.activity_ids) && op.activity_ids.length > 0;
    case 'CREATE_ACTIVITY':
      return (
        uuid(op.candidate_visit_id) &&
        uuid(op.selected_location_id) &&
        date(op.scheduled_date) &&
        Number.isFinite(op.duration_minutes) &&
        op.duration_minutes > 0
      );
    case 'SET_TIME':
      return uuid(op.activity_id) && validSpan(op);
    default:
      return false;
  }
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
function validPlanRequest({ auto, ...request }: PlanRequest) {
  return (
    revision(request.expected_plan_version) &&
    mode(request.travel_mode) &&
    unique(auto.dates, date) &&
    auto.dates.length > 0 &&
    unique(auto.selected_location_ids) &&
    unique(auto.locked_activity_ids) &&
    CLOCK.test(auto.day_start) &&
    CLOCK.test(auto.day_end) &&
    PACES.includes(auto.pace) &&
    (auto.base_location_id == null || uuid(auto.base_location_id))
  );
}

function validValidation(request: ValidationRequest) {
  return (
    revision(request.expected_plan_version) &&
    unique(request.dates, date) &&
    request.dates.length > 0 &&
    count(request.page_size) &&
    request.page_size >= 1 &&
    request.page_size <= 500 &&
    (request.travel_mode === undefined || mode(request.travel_mode)) &&
    (request.proposed_changes === undefined ||
      (Array.isArray(request.proposed_changes) && request.proposed_changes.every(validOperation)))
  );
}

function validPage(page: Page, request: ValidationRequest) {
  return (
    page.base_plan_version === request.expected_plan_version &&
    uuid(page.validation_id) &&
    instant(page.expires_at) &&
    count(page.total_warnings) &&
    Array.isArray(page.warnings) &&
    page.warnings.length <= Math.min(page.total_warnings, request.page_size) &&
    page.warnings.every(
      (w) =>
        text(w.reason) &&
        unique(w.activity_ids) &&
        w.activity_ids.length > 0 &&
        (w.missing_ms === undefined || count(w.missing_ms)),
    )
  );
}

function validDay(day: ProposedDay) {
  return (
    date(day.scheduled_date) &&
    Array.isArray(day.outcomes) &&
    unique(day.outcomes.map((o) => ('activity_id' in o ? o.activity_id : o.candidate_visit_id))) &&
    unique(day.scope_of_check.context_ids) &&
    day.outcomes.every((o) =>
      o.status === 'UNPLACED'
        ? text(o.reason)
        : ['SCHEDULED_CHECKED', 'SCHEDULED_CONDITIONAL', 'RETAINED_FIXED'].includes(o.status) &&
          validSpan(o.timing) &&
          (!o.explanation || Array.isArray(o.explanation.reasons)),
    ) &&
    [day.warnings, day.unchecked_constraints].every(
      (notes) =>
        Array.isArray(notes) && notes.every((n) => text(n.reason) && n.occurrence_ids.every(uuid)),
    ) &&
    (day.breaks === undefined ||
      (Array.isArray(day.breaks) &&
        day.breaks.every((b) => ['LUNCH', 'DINNER'].includes(b.kind) && validSpan(b))))
  );
}

const QUALITY = [
  'travel_minutes',
  'travel_km',
  'closed_visits',
  'tight_transfers',
  'overlaps',
] as const;
function validSummary(summary: PlanSummary) {
  return (
    ['CURRENT_PLAN', 'SAVED_ORDER'].includes(summary.baseline) &&
    [summary.before, summary.after].every((side) =>
      QUALITY.every((key) => Number.isFinite(side[key]) && side[key] >= 0),
    ) &&
    typeof summary.comparable === 'boolean' &&
    count(summary.scheduled) &&
    count(summary.requested) &&
    Array.isArray(summary.days) &&
    summary.days.every((day) => date(day.date) && Array.isArray(day.areas)) &&
    Array.isArray(summary.unassigned) &&
    summary.unassigned.every((entry) => text(entry.reason))
  );
}

/** Apply and Undo share the recommendations endpoint. Reject anything but a trip plan. */
function validProposal(p: Proposal) {
  return (
    p.type === 'ROUTE_ORDER' &&
    uuid(p.id) &&
    uuid(p.trip_id) &&
    revision(p.input_plan_version) &&
    instant(p.expires_at) &&
    typeof p.can_apply === 'boolean' &&
    validSummary(p.summary) &&
    Array.isArray(p.day_results) &&
    unique(
      p.day_results.map((day) => day.scheduled_date),
      date,
    ) &&
    p.day_results.every(validDay) &&
    Array.isArray(p.apply_groups) &&
    unique(
      p.apply_groups.map((group) => group.item_id),
      item,
    ) &&
    p.apply_groups.every((group) => group.dates.length > 0 && group.dates.every(date))
  );
}

function validApplied(p: Receipt, id: string, version: number, ids: readonly string[]) {
  const outcome = p.applied?.outcome;
  return (
    p.type === 'ROUTE_ORDER' &&
    p.id === id.toLowerCase() &&
    uuid(p.trip_id) &&
    p.status === 'APPLIED' &&
    (outcome === 'APPLIED' || outcome === 'NO_CHANGE') &&
    p.applied_plan_version === version + (outcome === 'APPLIED' ? 1 : 0) &&
    sameIds(p.applied?.item_ids ?? [], ids)
  );
}

function enabled(feature: keyof typeof config.travelDss) {
  if (config.dataMode !== 'api' || !config.travelDss[feature])
    throw new ApiError({ status: 403, code: 'DSS_DISABLED' });
}

function checkRequest(valid: () => boolean) {
  try {
    if (valid()) return;
  } catch {
    // Guard callers that construct a body from persisted or otherwise untyped state.
  }
  throw new ApiError({ status: 400, code: 'INVALID_DSS_REQUEST' });
}

async function post<T>(
  path: string,
  options: RequestOptions,
  valid: (data: T) => boolean,
): Promise<T> {
  let correlationId: string | null = null;
  try {
    const response = await apiRequest<T>(path, { ...options, method: 'POST' });
    correlationId = response.correlationId;
    if (response.status === 200 && valid(response.data)) return response.data;
  } catch (error) {
    if (
      error instanceof ApiError ||
      options.signal?.aborted ||
      (error instanceof Error && error.name === 'AbortError')
    )
      throw error;
    if (!(error instanceof SyntaxError || error instanceof TypeError)) throw error;
  }
  // A malformed 2xx may follow a committed Apply. Recovery must preserve its original key.
  throw new ApiError({ status: 502, code: 'INVALID_DSS_RESPONSE', correlationId, retryable: true });
}

export const dssApi = {
  /** Works out a whole plan. Nothing in the trip changes until it is applied. */
  async plan(tripId: string, request: PlanRequest, signal?: AbortSignal) {
    enabled('optimize');
    checkRequest(() => uuid(tripId) && validPlanRequest(request));
    return post<Proposal>(
      '/trips/' + tripId + '/recommendations/route-order',
      { body: request, signal },
      (p) =>
        validProposal(p) &&
        p.status === 'PREVIEWED' &&
        p.trip_id === tripId.toLowerCase() &&
        p.input_plan_version === request.expected_plan_version,
    );
  },
  async validate(tripId: string, request: ValidationRequest, signal?: AbortSignal) {
    enabled('validate');
    checkRequest(() => uuid(tripId) && validValidation(request));
    return post<Page>('/trips/' + tripId + '/schedule-validation', { body: request, signal }, (p) =>
      validPage(p, request),
    );
  },
  async apply(
    recommendationId: string,
    expectedVersion: number,
    itemIds: readonly string[],
    key: string,
  ) {
    enabled('optimize');
    checkRequest(
      () =>
        uuid(recommendationId) &&
        uuid(key) &&
        revision(expectedVersion) &&
        unique(itemIds, item) &&
        itemIds.length > 0 &&
        itemIds.length <= 100,
    );
    const ids = [...itemIds];
    return post<Receipt>(
      '/recommendations/' + recommendationId + '/apply',
      { body: { expected_plan_version: expectedVersion, item_ids: ids }, idempotencyKey: key },
      (p) => validApplied(p, recommendationId, expectedVersion, ids),
    );
  },
  /** Puts the plan back, as long as nobody has changed it since. */
  async undo(recommendationId: string, key: string) {
    enabled('optimize');
    checkRequest(() => uuid(recommendationId) && uuid(key));
    return post<Receipt>(
      '/recommendations/' + recommendationId + '/undo',
      { body: {}, idempotencyKey: key },
      (p) =>
        p.id === recommendationId.toLowerCase() && revision(p.applied?.undone_plan_version ?? 0),
    );
  },
  /** The must-sees of a province for these days, best first and without what is out of season. */
  async highlights(
    tripId: string,
    {
      province,
      from,
      to,
      exclude,
    }: { province: string; from: string; to: string; exclude: string[] },
    signal?: AbortSignal,
  ) {
    enabled('optimize');
    const { data } = await apiRequest<Highlight[]>(
      '/trips/' + encodeURIComponent(tripId) + '/places/highlights',
      {
        query: { province_code: province, limit: 12, from, to, exclude: exclude.join(',') },
        signal,
      },
    );
    return data;
  },
};
