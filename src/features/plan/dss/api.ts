import { ApiError, apiRequest, type RequestOptions } from '@/lib/api/client';
import type { components as Recommendations } from '@/lib/api/generated/recommendations';
import type { components as Travel } from '@/lib/api/generated/travel-dss';
import { config } from '@/lib/config';

type Schema = Travel['schemas'];
export type Preview = Schema['Preview'];
export type Page = Schema['Page'];
export type PreviewRequest = Schema['PreviewRequest'];
export type ValidationRequest = Schema['ValidationRequest'];
export type Operation = Schema['Operation'];
export type RouteReceipt = Recommendations['schemas']['RouteOrderRecommendation'];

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
      return (
        uuid(op.activity_id) &&
        instant(op.starts_at) &&
        instant(op.ends_at) &&
        Date.parse(op.ends_at) > Date.parse(op.starts_at)
      );
    default:
      return false;
  }
}

function validScope(scope: PreviewRequest) {
  return (
    revision(scope.expected_plan_version) &&
    mode(scope.travel_mode) &&
    ['ORDER_ONLY', 'ORDER_AND_TIME'].includes(scope.apply_mode) &&
    Array.isArray(scope.days) &&
    scope.days.length > 0 &&
    unique(
      scope.days.map((d) => d.scheduled_date),
      date,
    ) &&
    scope.days.every(
      (d) =>
        Array.isArray(d.requested) &&
        d.requested.length > 0 &&
        d.requested.every((r) =>
          'activity_id' in r
            ? uuid(r.activity_id) &&
              !('intent' in r || 'selected_location_id' in r || 'occurrence_key' in r)
            : r.intent === 'CREATE_ACTIVITY' &&
              uuid(r.selected_location_id) &&
              text(r.occurrence_key),
        ) &&
        unique(d.movable_activity_ids) &&
        Array.isArray(d.available_windows) &&
        d.available_windows.length > 0 &&
        d.available_windows.every(
          (w) =>
            instant(w.starts_at) &&
            instant(w.ends_at) &&
            Date.parse(w.ends_at) > Date.parse(w.starts_at),
        ),
    )
  );
}

function validValidation(request: ValidationRequest) {
  if (!revision(request.expected_plan_version)) return false;
  if ('validation_id' in request || 'cursor' in request)
    return (
      'validation_id' in request &&
      uuid(request.validation_id) &&
      text(request.cursor) &&
      request.cursor.length <= 512 &&
      Object.keys(request).length === 3
    );
  return (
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

function validEvidence(values: Schema['Evidence'][]) {
  return (
    Array.isArray(values) &&
    values.every(
      (e) =>
        text(e.id) &&
        text(e.source) &&
        text(e.record_id) &&
        typeof e.is_mock === 'boolean' &&
        (e.stale === null || typeof e.stale === 'boolean') &&
        (e.fetched_at === null || instant(e.fetched_at)) &&
        [e.revision, e.license, e.attribution].every((v) => v === null || typeof v === 'string'),
    )
  );
}

function validPage(page: Page, request: ValidationRequest) {
  if (
    page.base_plan_version !== request.expected_plan_version ||
    !uuid(page.validation_id) ||
    !instant(page.expires_at) ||
    ![page.candidate_hash, page.evidence_hash, page.result_hash].every(text) ||
    !['CHECKED', 'PARTIAL', 'UNCHECKED'].includes(page.travel_check) ||
    !count(page.unchecked_legs) ||
    (page.travel_check === 'CHECKED' && page.unchecked_legs !== 0) ||
    !count(page.total_warnings) ||
    !Array.isArray(page.warnings) ||
    page.warnings.length > page.total_warnings ||
    !validEvidence(page.provider_evidence) ||
    (page.degradation_reason !== undefined && !text(page.degradation_reason))
  )
    return false;
  if ('validation_id' in request) {
    if (
      page.validation_id !== request.validation_id.toLowerCase() ||
      request.cursor === page.next_cursor
    )
      return false;
  } else if (
    page.warnings.length > request.page_size ||
    page.has_more !== page.total_warnings > page.warnings.length
  )
    return false;
  return (
    typeof page.has_more === 'boolean' &&
    (page.has_more
      ? text(page.next_cursor) &&
        page.warnings.length > 0 &&
        page.warnings.length < page.total_warnings
      : page.next_cursor === null) &&
    page.warnings.every(
      (w) =>
        text(w.reason) &&
        unique(w.activity_ids) &&
        w.activity_ids.length > 0 &&
        (w.missing_ms === undefined || count(w.missing_ms)),
    )
  );
}

function validSummary(
  c: Schema['Counts'],
  proposal: Schema['Assessment'],
  result: Schema['Assessment'],
) {
  return (
    [c.requested, c.retained_fixed, c.scheduled_checked, c.scheduled_conditional, c.unplaced].every(
      count,
    ) &&
    c.requested === c.scheduled_checked + c.scheduled_conditional + c.retained_fixed + c.unplaced &&
    [proposal, result].every(
      (a) =>
        ['FEASIBLE', 'INFEASIBLE', 'INDETERMINATE'].includes(a.feasibility) &&
        a.completeness === (c.unplaced ? 'PARTIAL' : 'COMPLETE') &&
        a.scheduled === c.scheduled_checked + c.scheduled_conditional &&
        a.unplaced === c.unplaced &&
        a.retained_fixed === c.retained_fixed,
    )
  );
}

function validDay(day: Schema['DayResult'] | undefined, scope: Schema['DayScope']) {
  if (!day || !Array.isArray(day.outcomes)) return false;
  const ids = day.outcomes.map((o) => ('activity_id' in o ? o.activity_id : o.candidate_visit_id));
  return (
    unique(ids) &&
    sameIds(ids, day.scope_of_check.requested_ids) &&
    unique(day.scope_of_check.context_ids) &&
    unique(day.ordered_occurrence_ids) &&
    day.counts.requested === scope.requested.length &&
    day.counts.requested === ids.length &&
    validSummary(day.counts, day.proposal_assessment, day.resulting_plan_assessment) &&
    day.outcomes.every((o) => {
      const known = scope.requested.some((r) =>
        'activity_id' in r
          ? 'activity_id' in o && r.activity_id.toLowerCase() === o.activity_id
          : 'candidate_visit_id' in o &&
            r.occurrence_key === o.occurrence_key &&
            r.selected_location_id.toLowerCase() === o.selected_location_id,
      );
      if (!known) return false;
      if (o.status === 'UNPLACED') return text(o.reason);
      return (
        ['SCHEDULED_CHECKED', 'SCHEDULED_CONDITIONAL', 'RETAINED_FIXED'].includes(o.status) &&
        instant(o.timing.starts_at) &&
        instant(o.timing.ends_at) &&
        Date.parse(o.timing.ends_at) > Date.parse(o.timing.starts_at) &&
        Number.isFinite(o.timing.duration_minutes) &&
        o.timing.duration_minutes > 0 &&
        text(o.timing.duration_origin)
      );
    }) &&
    [day.warnings, day.assumptions, day.unchecked_constraints].every(
      (notes) =>
        Array.isArray(notes) &&
        notes.every(
          (n) =>
            text(n.reason) &&
            Array.isArray(n.occurrence_ids) &&
            n.occurrence_ids.every(uuid) &&
            Array.isArray(n.evidence_ids) &&
            n.evidence_ids.every(text),
        ),
    )
  );
}

function validGroup(group: Schema['Group'], scope: PreviewRequest) {
  if (
    !unique(group.dates, date) ||
    !group.dates.length ||
    !group.dates.every((d) => scope.days.some((day) => day.scheduled_date === d)) ||
    !unique(group.before_order) ||
    !unique(group.resulting_order) ||
    !Array.isArray(group.operations) ||
    !group.operations.length ||
    !group.operations.every(validOperation)
  )
    return false;
  const created = group.operations.flatMap((op) =>
    op.type === 'CREATE_ACTIVITY' ? [op.candidate_visit_id] : [],
  );
  return (
    sameIds(group.resulting_order, [...group.before_order, ...created]) &&
    group.operations.every((op) => {
      if (op.type === 'SET_TIME')
        return (
          scope.apply_mode === 'ORDER_AND_TIME' && group.resulting_order.includes(op.activity_id)
        );
      if (op.type === 'CREATE_ACTIVITY') return group.dates.includes(op.scheduled_date);
      return (
        op.activity_ids.length === group.resulting_order.length &&
        op.activity_ids.every((id, i) => id === group.resulting_order[i])
      );
    })
  );
}

// Apply and Ignore share the legacy recommendations endpoint. Reject unrelated receipts.
function validRoute(p: Preview) {
  if (
    p.type !== 'ROUTE_ORDER' ||
    !uuid(p.id) ||
    p.id !== p.recommendation_id ||
    !uuid(p.trip_id) ||
    !validScope(p.scope) ||
    p.base_plan_version !== p.input_plan_version ||
    p.input_plan_version !== p.scope.expected_plan_version ||
    !instant(p.expires_at) ||
    !instant(p.generated_at) ||
    Date.parse(p.expires_at) <= Date.parse(p.generated_at) ||
    !text(p.input_hash) ||
    !text(p.evidence_hash) ||
    !text(p.search_stop_reason) ||
    !text(p.versions.algorithm) ||
    !validEvidence(p.provider_evidence) ||
    !validSummary(p.counts, p.proposal_assessment, p.resulting_plan_assessment) ||
    !Array.isArray(p.day_results) ||
    !sameIds(
      p.day_results.map((d) => d.scheduled_date),
      p.scope.days.map((d) => d.scheduled_date),
    ) ||
    !Array.isArray(p.apply_groups) ||
    !unique(
      p.apply_groups.map((g) => g.item_id),
      item,
    ) ||
    p.applicable !== p.apply_groups.length > 0 ||
    typeof p.can_apply !== 'boolean' ||
    (p.can_apply && (!p.applicable || p.status !== 'PREVIEWED'))
  )
    return false;
  return (
    p.counts.requested === p.scope.days.reduce((n, d) => n + d.requested.length, 0) &&
    p.scope.days.every((d) =>
      validDay(
        p.day_results.find((day) => day.scheduled_date === d.scheduled_date),
        d,
      ),
    ) &&
    p.apply_groups.every((g) => validGroup(g, p.scope))
  );
}

function validApplied(p: RouteReceipt, id: string, version: number, ids: readonly string[]) {
  const applied = p.applied;
  if (
    !validRoute(p) ||
    p.id !== id.toLowerCase() ||
    p.status !== 'APPLIED' ||
    p.input_plan_version !== version ||
    !applied ||
    !['NO_CHANGE', 'APPLIED'].includes(applied.outcome ?? '') ||
    p.applied_plan_version !== version + (applied.outcome === 'APPLIED' ? 1 : 0) ||
    !applied.item_ids ||
    !sameIds(applied.item_ids, ids) ||
    !Array.isArray(applied.created)
  )
    return false;
  const selected = p.apply_groups.filter((g) => ids.includes(g.item_id));
  const created = selected.flatMap((g) =>
    g.operations.flatMap((op) => (op.type === 'CREATE_ACTIVITY' ? [op.candidate_visit_id] : [])),
  );
  return (
    selected.length === ids.length &&
    unique(applied.created.map((c) => c.activity_id)) &&
    sameIds(
      created,
      applied.created.map((c) => c.candidate_visit_id),
    ) &&
    (applied.outcome !== 'NO_CHANGE' || !created.length)
  );
}

function enabled(feature: keyof typeof config.travelDss) {
  // Optimize also validates its draft before Apply, even if standalone checks are hidden.
  const allowed =
    config.travelDss[feature] || (feature === 'validate' && config.travelDss.optimize);
  if (config.dataMode !== 'api' || !allowed)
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
  async preview(tripId: string, request: PreviewRequest, signal?: AbortSignal) {
    enabled('optimize');
    checkRequest(() => uuid(tripId) && validScope(request));
    return post<Preview>(
      '/trips/' + tripId + '/recommendations/route-order',
      { body: request, signal },
      (p) =>
        validRoute(p) &&
        p.status === 'PREVIEWED' &&
        p.trip_id === tripId.toLowerCase() &&
        p.applied_plan_version === null &&
        !p.applied &&
        p.input_plan_version === request.expected_plan_version &&
        p.scope.travel_mode === request.travel_mode &&
        p.scope.apply_mode === request.apply_mode &&
        p.day_results.length === request.days.length &&
        request.days.every((day) =>
          validDay(
            p.day_results.find((d) => d.scheduled_date === day.scheduled_date),
            day,
          ),
        ),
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
    return post<RouteReceipt>(
      '/recommendations/' + recommendationId + '/apply',
      { body: { expected_plan_version: expectedVersion, item_ids: ids }, idempotencyKey: key },
      (p) => validApplied(p, recommendationId, expectedVersion, ids),
    );
  },
  async ignore(recommendationId: string) {
    enabled('optimize');
    checkRequest(() => uuid(recommendationId));
    return post<RouteReceipt>(
      '/recommendations/' + recommendationId + '/ignore',
      { body: {} },
      (p) =>
        validRoute(p) &&
        p.id === recommendationId.toLowerCase() &&
        ['REJECTED', 'EXPIRED'].includes(p.status) &&
        p.applied_plan_version === null &&
        !p.applied,
    );
  },
};
