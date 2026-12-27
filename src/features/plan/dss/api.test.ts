import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config } from '@/lib/config';
import { ApiError } from '@/lib/api/client';
import { dssApi, type ValidationRequest } from './api';
import { DATES, day, proposal, visit } from './planner.fixtures';
import type { PlanRequest, Proposal } from './planner-types';

vi.mock('@/lib/config', () => ({
  config: { dataMode: 'api', travelDss: { optimize: true, validate: true } },
}));
const mockFetch = vi.fn<typeof fetch>();
const id = (n: number) => 'e36ca040-98cf-435d-82aa-' + String(n).padStart(12, '0');
const trip = id(1),
  receipt = id(2),
  key = id(3),
  activity = id(4),
  location = id(5);
const request: PlanRequest = {
  expected_plan_version: 3,
  travel_mode: 'DRIVING',
  auto: {
    dates: [DATES[0]],
    selected_location_ids: [location],
    locked_activity_ids: [activity],
    day_start: '08:00',
    day_end: '22:00',
    pace: 'BALANCED',
    meal_breaks: true,
    base_location_id: null,
  },
};
const suggested = (patch: Partial<Proposal> = {}) =>
  proposal(
    [
      day([
        visit(21, location, '08:00', '09:00', { reasons: ['BEST_TIME'] }),
        { activity_id: activity, status: 'UNPLACED', reason: 'DAYS_FULL' },
      ]),
    ],
    {},
    { id: receipt, recommendation_id: receipt, trip_id: trip, ...patch },
  );
const item = '1'.repeat(24);
const applied = (patch: object = {}) => ({
  ...suggested(),
  generated_at: 'then',
  expires_at: 'later',
  status: 'APPLIED',
  can_apply: false,
  applied_plan_version: 4,
  applied: { outcome: 'APPLIED', item_ids: [item], created: [], undone_plan_version: null },
  ...patch,
});
const check: ValidationRequest = {
  expected_plan_version: 3,
  dates: [DATES[0]],
  travel_mode: 'CYCLING',
  page_size: 1,
  proposed_changes: [{ type: 'REORDER', activity_ids: [activity] }],
};
const page = () => ({
  validation_id: id(7),
  base_plan_version: 3,
  expires_at: DATES[0] + 'T00:10:00Z',
  total_warnings: 2,
  warnings: [{ reason: 'OVERLAP', activity_ids: [activity, location] }],
});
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

describe('the planner on the wire', () => {
  it('asks for a plan, can be stopped, and never sends a write key', async () => {
    const data = suggested({ can_apply: false });
    ok(data);
    const { signal } = new AbortController();
    await expect(dssApi.plan(trip, request, signal)).resolves.toEqual(data);
    expect(
      postAt(0, '/trips/' + trip + '/recommendations/route-order', request, signal).has(
        'Idempotency-Key',
      ),
    ).toBe(false);
  });

  it('accepts a plan in which nothing found a time', async () => {
    ok({ ...suggested(), day_results: [], apply_groups: [], can_apply: false });
    await expect(dssApi.plan(trip, request)).resolves.toMatchObject({ day_results: [] });
  });

  it('uses the same key again after an uncertain answer', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('connection lost'));
    ok(applied());
    await expect(dssApi.apply(receipt, 3, [item], key)).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    await expect(dssApi.apply(receipt, 3, [item], key)).resolves.toEqual(applied());
    for (const i of [0, 1])
      expect(
        postAt(i, '/recommendations/' + receipt + '/apply', {
          item_ids: [item],
          expected_plan_version: 3,
        }).get('Idempotency-Key'),
      ).toBe(key);
  });

  it('undoes one plan and believes it only with the version it produced', async () => {
    const undone = applied({ applied: { ...applied().applied, undone_plan_version: 5 } });
    ok(undone);
    ok(applied());
    await expect(dssApi.undo(receipt, key)).resolves.toEqual(undone);
    expect(postAt(0, '/recommendations/' + receipt + '/undo', {}).get('Idempotency-Key')).toBe(key);
    await expect(dssApi.undo(receipt, key)).rejects.toMatchObject({ code: 'INVALID_DSS_RESPONSE' });
  });

  it('reads the highlights of a province', async () => {
    ok([]);
    const days = { province: '48', from: DATES[0], to: DATES[2], exclude: ['a', 'b'] };
    await expect(dssApi.highlights(trip, days)).resolves.toEqual([]);
    expect(mockFetch.mock.calls[0]?.[0]).toBe(
      '/api/v1/trips/' +
        trip +
        '/places/highlights?province_code=48&limit=12&from=2027-01-08&to=2027-01-10&exclude=a%2Cb',
    );
  });

  it('sends nothing while switched off, nor from the offline demo', async () => {
    config.travelDss = { optimize: false, validate: false };
    await expect(dssApi.plan(trip, request)).rejects.toMatchObject({ code: 'DSS_DISABLED' });
    await expect(dssApi.validate(trip, check)).rejects.toMatchObject({ code: 'DSS_DISABLED' });
    config.dataMode = 'mock';
    config.travelDss = { optimize: true, validate: true };
    await expect(dssApi.apply(receipt, 3, [item], key)).rejects.toMatchObject({
      code: 'DSS_DISABLED',
    });
    await expect(dssApi.undo(receipt, key)).rejects.toMatchObject({ code: 'DSS_DISABLED' });
    await expect(
      dssApi.highlights(trip, { province: '48', from: '', to: '', exclude: [] }),
    ).rejects.toMatchObject({ code: 'DSS_DISABLED' });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('stops requests that cannot be right before they leave', async () => {
    const auto = (patch: object) => ({ ...request, auto: { ...request.auto, ...patch } });
    for (const promise of [
      dssApi.apply(receipt, 3, [], key),
      dssApi.apply(receipt, 3, [activity], key),
      dssApi.apply(receipt, 3, [item, item], key),
      dssApi.apply(receipt, 0, [item], key),
      dssApi.undo(receipt, ''),
      dssApi.plan(trip, auto({ dates: [] })),
      dssApi.plan(trip, auto({ day_end: '24:30' })),
      dssApi.plan(trip, auto({ selected_location_ids: [location, location] })),
      dssApi.validate(trip, { ...check, page_size: 0 }),
    ])
      await expect(promise).rejects.toMatchObject({ code: 'INVALID_DSS_REQUEST' });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each([
    { trip_id: id(90) },
    { input_plan_version: 8 },
    { can_apply: 'true' },
    { summary: undefined },
    { summary: { ...suggested().summary, comparable: undefined } },
    { summary: { ...suggested().summary, before: { travel_minutes: -1 } } },
    { apply_groups: [...suggested().apply_groups, ...suggested().apply_groups] },
    { day_results: [{ ...suggested().day_results[0], outcomes: [{ activity_id: activity }] }] },
    { day_results: [{ ...suggested().day_results[0], breaks: [{ kind: 'TEA' }] }] },
  ])('rejects a malformed plan or one for another trip %#', async (patch) => {
    ok({ ...suggested(), ...patch });
    await expect(dssApi.plan(trip, request)).rejects.toMatchObject({
      code: 'INVALID_DSS_RESPONSE',
      correlationId: 'cid',
    });
  });

  it.each([
    { applied_plan_version: 3 },
    { id: id(20) },
    { type: 'ALL' },
    { applied: { ...applied().applied, item_ids: [] } },
  ])('treats an unclear receipt %# as "maybe saved"', async (patch) => {
    ok(applied(patch));
    await expect(dssApi.apply(receipt, 3, [item], key)).rejects.toMatchObject({
      code: 'INVALID_DSS_RESPONSE',
      status: 502,
      retryable: true,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('checks a draft and rejects an answer about another version', async () => {
    ok(page());
    ok({ ...page(), base_plan_version: 9 });
    ok({ ...page(), total_warnings: 0 });
    await expect(dssApi.validate(trip, check)).resolves.toEqual(page());
    postAt(0, '/trips/' + trip + '/schedule-validation', check);
    for (let i = 0; i < 2; i++)
      await expect(dssApi.validate(trip, check)).rejects.toMatchObject({
        code: 'INVALID_DSS_RESPONSE',
      });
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
      await expect(dssApi.plan(trip, request)).rejects.toMatchObject({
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
    await expect(dssApi.plan(trip, request)).rejects.toBeInstanceOf(ApiError);
    const controller = new AbortController();
    controller.abort();
    mockFetch.mockRejectedValueOnce(controller.signal.reason);
    await expect(dssApi.validate(trip, check, controller.signal)).rejects.toBe(
      controller.signal.reason,
    );
  });
});
