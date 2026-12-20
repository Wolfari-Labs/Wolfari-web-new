import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config } from '@/lib/config';
import { ApiError } from '@/lib/api/client';
import {
  dssApi,
  type Preview,
  type PreviewRequest,
  type Page,
  type ValidationRequest,
} from './api';

vi.mock('@/lib/config', () => ({
  config: { dataMode: 'api', travelDss: { optimize: true, validate: true } },
}));
const mockFetch = vi.fn<typeof fetch>();
const id = (n: number) => 'e36ca040-98cf-435d-82aa-' + String(n).padStart(12, '0');
const trip = id(1),
  receipt = id(2),
  key = id(3),
  activity = id(4),
  location = id(5),
  candidate = id(6);
const item = '0123456789abcdef01234567';
const date = '2027-01-01';
const interval = { starts_at: date + 'T08:00:00+07:00', ends_at: date + 'T09:00:00+07:00' };
const request: PreviewRequest = {
  expected_plan_version: 7,
  travel_mode: 'WALKING',
  apply_mode: 'ORDER_ONLY',
  days: [
    {
      scheduled_date: date,
      requested: [
        { activity_id: activity },
        { intent: 'CREATE_ACTIVITY', occurrence_key: 'visit2', selected_location_id: location },
      ],
      available_windows: [interval],
      movable_activity_ids: [],
    },
  ],
};

function preview(): Preview {
  const counts = {
    requested: 2,
    scheduled_checked: 1,
    scheduled_conditional: 0,
    retained_fixed: 0,
    unplaced: 1,
  };
  const assessment = {
    completeness: 'PARTIAL',
    feasibility: 'INDETERMINATE',
    scheduled: 1,
    retained_fixed: 0,
    unplaced: 1,
  } as const;
  return {
    id: receipt,
    recommendation_id: receipt,
    trip_id: trip,
    type: 'ROUTE_ORDER',
    status: 'PREVIEWED',
    base_plan_version: 7,
    input_plan_version: 7,
    applied_plan_version: null,
    can_apply: true,
    applicable: true,
    input_hash: 'a'.repeat(64),
    evidence_hash: 'b'.repeat(64),
    generated_at: date + 'T00:00:00Z',
    expires_at: date + 'T00:30:00Z',
    scope: request,
    counts,
    proposal_assessment: assessment,
    resulting_plan_assessment: assessment,
    provider_evidence: [],
    search_stop_reason: 'COMPLETE',
    versions: {
      algorithm: 'v1',
      catalog: 'v1',
      policy: 'v1',
      config: 'v1',
      enrichment: 'v1',
      graph: null,
      profile: null,
    },
    day_results: [
      {
        scheduled_date: date,
        counts,
        proposal_assessment: assessment,
        resulting_plan_assessment: assessment,
        warnings: [],
        assumptions: [],
        unchecked_constraints: [],
        scope_of_check: { requested_ids: [activity, candidate], context_ids: [] },
        ordered_occurrence_ids: [candidate, activity],
        outcomes: [
          { activity_id: activity, status: 'UNPLACED', reason: 'NEEDS_DURATION' },
          {
            candidate_visit_id: candidate,
            occurrence_key: 'visit2',
            selected_location_id: location,
            status: 'SCHEDULED_CHECKED',
            timing: {
              ...interval,
              duration_minutes: 60,
              duration_origin: 'SAVED',
              duration_policy_version: null,
            },
          },
        ],
      },
    ],
    apply_groups: [
      {
        item_id: item,
        dates: [date],
        before_order: [activity],
        resulting_order: [candidate, activity],
        operations: [
          {
            type: 'CREATE_ACTIVITY',
            candidate_visit_id: candidate,
            selected_location_id: location,
            scheduled_date: date,
            duration_minutes: 60,
          },
          { type: 'REORDER', activity_ids: [candidate, activity] },
        ],
      },
    ],
  };
}
const applied = () => ({
  ...preview(),
  status: 'APPLIED',
  can_apply: false,
  applied_plan_version: 8,
  applied: {
    outcome: 'APPLIED',
    item_ids: [item],
    created: [{ candidate_visit_id: candidate, activity_id: id(10) }],
  },
});
const check: ValidationRequest = {
  expected_plan_version: 7,
  dates: [date],
  travel_mode: 'CYCLING',
  page_size: 1,
  proposed_changes: preview().apply_groups[0]!.operations,
};
const next: ValidationRequest = {
  expected_plan_version: 7,
  validation_id: id(7),
  cursor: 'opaque',
};
function page(): Page {
  return {
    validation_id: id(7),
    base_plan_version: 7,
    expires_at: date + 'T00:10:00Z',
    evidence_hash: 'a'.repeat(64),
    result_hash: 'b'.repeat(64),
    candidate_hash: 'c'.repeat(64),
    provider_evidence: [],
    travel_check: 'PARTIAL',
    degradation_reason: 'ROUTE_UNAVAILABLE',
    unchecked_legs: 1,
    has_more: true,
    next_cursor: 'opaque',
    total_warnings: 2,
    warnings: [{ reason: 'OVERLAP', activity_ids: [activity, candidate] }],
  };
}
function ok(data: unknown) {
  mockFetch.mockResolvedValueOnce(Response.json({ data, meta: { correlation_id: 'cid' } }));
}
function postAt(index: number, url: string, body: unknown, signal?: AbortSignal) {
  const [path, init] = mockFetch.mock.calls[index]!;
  expect(path).toBe('/api/v1' + url);
  expect(init?.method).toBe('POST');
  expect(JSON.parse(String(init?.body))).toEqual(body);
  expect(init?.signal).toBe(signal);
  return new Headers(init?.headers);
}
beforeEach(() => {
  vi.stubGlobal('fetch', mockFetch);
  config.dataMode = 'api';
  config.travelDss = { optimize: true, validate: true };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  mockFetch.mockReset();
});

describe('Travel DSS Gateway adapter', () => {
  it('keeps read-only previews and unplaced visits, forwards cancellation and adds no Apply key', async () => {
    const data = { ...preview(), can_apply: false };
    ok(data);
    const { signal } = new AbortController();
    await expect(dssApi.preview(trip, request, signal)).resolves.toEqual(data);
    expect(
      postAt(0, '/trips/' + trip + '/recommendations/route-order', request, signal).has(
        'Idempotency-Key',
      ),
    ).toBe(false);
  });
  it('only submits exact draft operations on the initial page and preserves unchecked warnings', async () => {
    config.travelDss = { optimize: true, validate: false };
    const one = page(),
      two = {
        ...one,
        has_more: false,
        next_cursor: null,
        warnings: [
          {
            reason: 'INSUFFICIENT_TRAVEL_TIME',
            activity_ids: [candidate, activity],
            missing_ms: 71000,
          },
        ],
      };
    ok(one);
    ok(two);
    const { signal } = new AbortController();
    await expect(dssApi.validate(trip, check, signal)).resolves.toEqual(one);
    await expect(dssApi.validate(trip, next, signal)).resolves.toEqual(two);
    postAt(0, '/trips/' + trip + '/schedule-validation', check, signal);
    postAt(1, '/trips/' + trip + '/schedule-validation', next, signal);
  });
  it('keeps the exact Apply key and item ids across an uncertain outcome', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('connection lost'));
    ok(applied());
    await expect(dssApi.apply(receipt, 7, [item], key)).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      retryable: true,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    await expect(dssApi.apply(receipt, 7, [item], key)).resolves.toEqual(applied());
    for (const i of [0, 1])
      expect(
        postAt(i, '/recommendations/' + receipt + '/apply', {
          item_ids: [item],
          expected_plan_version: 7,
        }).get('Idempotency-Key'),
      ).toBe(key);
  });
  it('accepts a no-change receipt at the base version', async () => {
    const data = applied();
    const day = data.day_results[0]!;
    const other = id(8);
    data.scope = {
      ...request,
      days: [
        { ...request.days[0]!, requested: [{ activity_id: activity }, { activity_id: other }] },
      ],
    };
    day.scope_of_check.requested_ids = [activity, other];
    day.ordered_occurrence_ids = [activity, other];
    day.outcomes[1] = {
      activity_id: other,
      status: 'SCHEDULED_CHECKED',
      timing: {
        ...interval,
        duration_minutes: 60,
        duration_origin: 'SAVED',
        duration_policy_version: null,
      },
    };
    data.apply_groups = [
      {
        item_id: item,
        dates: [date],
        before_order: [activity, other],
        resulting_order: [activity, other],
        operations: [{ type: 'REORDER', activity_ids: [activity, other] }],
      },
    ];
    data.applied = { outcome: 'NO_CHANGE', created: [], item_ids: [item] };
    data.applied_plan_version = 7;
    ok(data);
    await expect(dssApi.apply(receipt, 7, [item], key)).resolves.toEqual(data);
  });
  it('sends an explicit empty Ignore and rejects another recommendation type', async () => {
    const data = { ...preview(), status: 'REJECTED', can_apply: false };
    ok(data);
    ok({ ...data, type: 'PACKING' });
    await expect(dssApi.ignore(receipt)).resolves.toEqual(data);
    postAt(0, '/recommendations/' + receipt + '/ignore', {});
    await expect(dssApi.ignore(receipt)).rejects.toMatchObject({ code: 'INVALID_DSS_RESPONSE' });
  });
  it('blocks disabled endpoints and prevents mock mode from posting even with both flags forced on', async () => {
    config.travelDss = { optimize: false, validate: false };
    await expect(dssApi.preview(trip, request)).rejects.toMatchObject({ code: 'DSS_DISABLED' });
    await expect(dssApi.validate(trip, check)).rejects.toMatchObject({ code: 'DSS_DISABLED' });
    config.dataMode = 'mock';
    config.travelDss = { optimize: true, validate: true };
    await expect(dssApi.apply(receipt, 7, [item], key)).rejects.toMatchObject({
      code: 'DSS_DISABLED',
    });
    await expect(dssApi.ignore(receipt)).rejects.toMatchObject({ code: 'DSS_DISABLED' });
    expect(mockFetch).not.toHaveBeenCalled();
  });
  it('blocks invalid group keys, duplicate groups, wrong versions, mixed paging and bare POI inputs before POST', async () => {
    for (const promise of [
      dssApi.apply(receipt, 7, [], key),
      dssApi.apply(receipt, 7, [activity], key),
      dssApi.apply(receipt, 7, [item, item], key),
      dssApi.apply(receipt, 7, [item], ''),
      dssApi.apply(receipt, 0, [item], key),
      dssApi.validate(trip, { ...next, ...check }),
      dssApi.preview(trip, {
        ...request,
        days: [{ ...request.days[0]!, requested: [{ selected_location_id: location }] }],
      } as PreviewRequest),
    ])
      await expect(promise).rejects.toMatchObject({ code: 'INVALID_DSS_REQUEST' });
    expect(mockFetch).not.toHaveBeenCalled();
  });
  it.each([
    { trip_id: id(90) },
    { input_plan_version: 8 },
    { can_apply: 'true' },
    { day_results: [] },
    { scope: { ...request, travel_mode: 'CYCLING' } },
    { apply_groups: [{ ...preview().apply_groups[0], resulting_order: [candidate] }] },
    {
      apply_groups: [
        {
          ...preview().apply_groups[0],
          operations: [{ type: 'SET_TIME', activity_id: activity, ...interval }],
        },
      ],
    },
    { apply_groups: [...preview().apply_groups, ...preview().apply_groups] },
    { provider_evidence: [{ is_mock: 'false' }] },
    { counts: { requested: 2 } },
  ])('rejects malformed or mismatched preview %#', async (patch) => {
    ok({ ...preview(), ...patch });
    await expect(dssApi.preview(trip, request)).rejects.toMatchObject({
      code: 'INVALID_DSS_RESPONSE',
      correlationId: 'cid',
    });
  });
  it.each([
    { base_plan_version: 9 },
    { next_cursor: null },
    { total_warnings: 0 },
    { travel_check: 'CHECKED' },
    { warnings: [{ reason: 'x', activity_ids: [activity], missing_ms: -2 }] },
  ])('rejects inconsistent validation page %#', async (patch) => {
    ok({ ...page(), ...patch });
    await expect(dssApi.validate(trip, check)).rejects.toMatchObject({
      code: 'INVALID_DSS_RESPONSE',
    });
  });
  it('rejects a page from another snapshot or a cursor that repeats itself', async () => {
    ok({ ...page(), validation_id: id(55), next_cursor: 'other' });
    ok(page());
    for (let i = 0; i < 2; i++)
      await expect(dssApi.validate(trip, next)).rejects.toMatchObject({
        code: 'INVALID_DSS_RESPONSE',
      });
  });
  it.each([
    { applied_plan_version: 7 },
    { id: id(20), recommendation_id: id(20) },
    { type: 'ALL' },
    { applied: { ...applied().applied, item_ids: [] } },
    { applied: { ...applied().applied, created: [] } },
  ])('rejects an invalid Apply receipt %# and marks the outcome uncertain', async (patch) => {
    ok({ ...applied(), ...patch });
    await expect(dssApi.apply(receipt, 7, [item], key)).rejects.toMatchObject({
      code: 'INVALID_DSS_RESPONSE',
      status: 502,
      retryable: true,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
  it('preserves typed Gateway errors, details and Retry-After without retrying automatically', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-01T00:00:00Z'));
    for (const [header, seconds] of [
      ['12', 12],
      ['0', 0],
      ['Fri, 01 Jan 2027 00:00:06 GMT', 6],
      ['-3', null],
      ['1.5', null],
    ] as const) {
      mockFetch.mockResolvedValueOnce(
        Response.json(
          {
            error: {
              code: 'RESOURCE_EXHAUSTED',
              details: { reason: 'DSS_QUEUE_FULL' },
              retryable: true,
            },
            meta: { correlation_id: 'cid' },
          },
          { status: 429, headers: { 'Retry-After': header } },
        ),
      );
      await expect(dssApi.preview(trip, request)).rejects.toMatchObject({
        code: 'RESOURCE_EXHAUSTED',
        status: 429,
        details: { reason: 'DSS_QUEUE_FULL' },
        correlationId: 'cid',
        retryAfterSeconds: seconds,
      });
    }
    expect(mockFetch).toHaveBeenCalledTimes(5);
  });
  it('wraps malformed JSON but preserves AbortError', async () => {
    mockFetch.mockResolvedValueOnce(new Response('{'));
    await expect(dssApi.preview(trip, request)).rejects.toBeInstanceOf(ApiError);
    const controller = new AbortController();
    controller.abort();
    mockFetch.mockRejectedValueOnce(controller.signal.reason);
    await expect(dssApi.validate(trip, check, controller.signal)).rejects.toBe(
      controller.signal.reason,
    );
  });
});
