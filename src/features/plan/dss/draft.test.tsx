import { act, fireEvent, renderHook, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import '@/i18n';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { tripKeys } from '@/features/trips/queries';
import { ApiError } from '@/lib/api/client';
import { createMockPlanRepository } from '../plan-repository.mock';
import { planKeys } from '../queries';
import { draftReview, mayApply, selectedGroups, type Draft } from './draft';
import { useTravelApply } from './apply';
import { useDraftGate } from './save-check';
import { dssApi, type Preview, type Page } from './api';
const trip = MOCK_TRIPS[0]!;
const data = await createMockPlanRepository().get(trip.id);
const activity = {
  ...data.activities[0]!,
  position: 0,
  scheduled_date: '2026-12-21',
  starts_at: null,
  ends_at: null,
};
const other = { ...activity, id: 'other', position: 1, scheduled_date: '2026-12-22' };
const plan = {
  ...data,
  trip_id: trip.id,
  activities: [activity, other],
  permissions: { ...data.permissions, can_edit: true },
};
const zone = 'Asia/Ho_Chi_Minh';
const times = { startsAt: '2026-12-21T19:00:00Z', endsAt: '2026-12-21T19:35:00Z' };
const version = plan.plan_version;
const first = {
  item_id: 'first',
  dates: ['2026-12-21'],
  before_order: [activity.id],
  resulting_order: [activity.id],
  operations: [{ type: 'REORDER' as const, activity_ids: [activity.id] }],
};
const second = {
  ...first,
  item_id: 'second',
  dates: ['2026-12-22', '2026-12-23'],
  operations: [{ type: 'REORDER' as const, activity_ids: [other.id] }],
};
const preview = {
  id: 'id',
  recommendation_id: 'id',
  status: 'PREVIEWED',
  trip_id: trip.id,
  base_plan_version: version,
  input_plan_version: version,
  applicable: true,
  can_apply: true,
  expires_at: new Date(Date.now() + 1200000).toISOString(),
  scope: { travel_mode: 'WALKING' },
  apply_groups: [first, second],
} as unknown as Preview;
const review = (draft: Draft) => draftReview(draft, plan, zone, undefined, 'candidate');
afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});
describe('travel drafts', () => {
  it('skips editorial changes and never claims to validate unsupported actions', () => {
    expect(
      review({ kind: 'edit', activity, change: { description: 'note', title: 'New' } }),
    ).toEqual({ skip: true });
    for (const change of [
      { selectedLocationId: 'unrelated' },
      { startsAt: null, endsAt: null },
      { scheduledDate: '2026-12-22' },
    ])
      expect(review({ kind: 'edit', activity, change })).toHaveProperty('unsupported');
  });
  it('includes the old day, new local day and exact position when changing a timed visit', () => {
    expect(review({ kind: 'edit', activity, change: { ...times, position: 1 } })).toEqual({
      request: {
        expected_plan_version: version,
        page_size: 200,
        dates: ['2026-12-21', '2026-12-22'],
        proposed_changes: [
          {
            type: 'SET_TIME',
            activity_id: activity.id,
            starts_at: times.startsAt,
            ends_at: times.endsAt,
          },
          { type: 'REORDER', activity_ids: [other.id, activity.id] },
        ],
      },
    });
  });
  it('uses a distinct create intent and pairs the instant patch only when supported', () => {
    const input = {
      ...times,
      position: 2,
      scheduledDate: null,
      title: 'Visit',
      activityType: 'OTHER',
      selectedLocationId: 'saved',
    };
    const result = review({ kind: 'create', input });
    expect(result).toMatchObject({
      request: {
        dates: ['2026-12-22'],
        proposed_changes: [
          {
            type: 'CREATE_ACTIVITY',
            candidate_visit_id: 'candidate',
            duration_minutes: 35,
            selected_location_id: 'saved',
          },
          { type: 'SET_TIME', activity_id: 'candidate' },
        ],
      },
    });
    expect(review({ kind: 'create', input: { ...input, selectedLocationId: null } })).toEqual({
      unsupported: 'new',
    });
    expect(review({ kind: 'create', input: { ...input, startsAt: null, endsAt: null } })).toEqual({
      unsupported: 'new',
    });
  });
  it('does not bring another day into a day-local reorder', () => {
    expect(
      review({ kind: 'order', order: [other.id, activity.id], day: '2026-12-21' }),
    ).toMatchObject({ request: { proposed_changes: [first.operations[0]] } });
  });
  it('checks a move together with everything it pushes back, on both days', () => {
    const later = { startsAt: '2026-12-22T03:00:00Z', endsAt: '2026-12-22T04:00:00Z' };
    const moved = { startsAt: '2026-12-22T01:00:00Z', endsAt: '2026-12-22T02:00:00Z' };
    const shift = { id: other.id, change: later };
    const set = (activity_id: string, { startsAt, endsAt }: typeof later) => ({
      type: 'SET_TIME',
      activity_id,
      starts_at: startsAt,
      ends_at: endsAt,
    });
    expect(
      review({
        kind: 'shift',
        shifts: [{ id: activity.id, change: { ...moved, position: 1 } }, shift],
        day: '2026-12-22',
      }),
    ).toMatchObject({
      request: {
        dates: ['2026-12-21', '2026-12-22'],
        proposed_changes: [
          set(activity.id, moved),
          set(other.id, later),
          { type: 'REORDER', activity_ids: [activity.id, other.id] },
        ],
      },
    });
    // A move that leaves an activity without a time cannot be checked, and says so.
    const free = { scheduledDate: '2026-12-22', startsAt: null, endsAt: null };
    expect(
      review({
        kind: 'shift',
        shifts: [{ id: activity.id, change: free }, shift],
        day: '2026-12-22',
      }),
    ).toEqual({ unsupported: 'day' });
  });
  it('preserves whole selected groups and never assumes a vehicle', () => {
    expect(review({ kind: 'apply', preview, itemIds: ['second'] })).toEqual({
      request: {
        dates: second.dates,
        travel_mode: 'WALKING',
        proposed_changes: second.operations,
        expected_plan_version: version,
        page_size: 200,
      },
    });
    expect(selectedGroups(preview, ['second', 'second'])).toEqual([]);
    expect(selectedGroups(preview, ['unknown'])).toEqual([]);
  });
  it('requires both permission sources, a current version and a fresh proposal', () => {
    expect(mayApply(preview, ['first'], plan, Date.now())).toBe(true);
    for (const patch of [
      { applicable: false },
      { can_apply: false },
      { expires_at: 'bad' },
      { trip_id: 'other' },
      { status: 'REJECTED' as const },
      { base_plan_version: version + 1 },
    ])
      expect(mayApply({ ...preview, ...patch }, ['first'], plan, Date.now())).toBe(false);
    expect(
      mayApply(
        preview,
        ['first'],
        { ...plan, permissions: { ...plan.permissions, can_edit: false } },
        Date.now(),
      ),
    ).toBe(false);
  });
});

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(planKeys.plan(trip.id), plan);
  client.setQueryData(tripKeys.detail(trip.id), trip);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

describe('single confirmation and recovery', () => {
  it('prevents a double submission and rejects an outdated version during confirmation', async () => {
    const { client, wrapper } = setup();
    let resolve!: (value: boolean) => void;
    const check = vi.fn(
      () =>
        new Promise<boolean>((r) => {
          resolve = r;
        }),
    );
    const apply = vi.spyOn(dssApi, 'apply');
    const { result } = renderHook(() => useTravelApply(trip.id, trip, plan, check, vi.fn()), {
      wrapper,
    });
    await act(async () => {
      const pending = result.current.apply(preview, ['first']);
      expect(await result.current.apply(preview, ['first'])).toBe('cancelled');
      client.setQueryData(planKeys.plan(trip.id), { ...plan, plan_version: version + 1 });
      resolve(true);
      expect(await pending).toBe('refresh');
    });
    expect(check).toHaveBeenCalledOnce();
    expect(apply).not.toHaveBeenCalled();
  });
  it('recovers a lost Apply response after remount, with the same body and key and no automatic send', async () => {
    const { wrapper } = setup();
    const check = vi.fn(async () => true);
    const api = vi
      .spyOn(dssApi, 'apply')
      .mockRejectedValueOnce(new ApiError({ code: 'NETWORK_ERROR', status: 0 }))
      .mockResolvedValueOnce({
        ...preview,
        applied: { outcome: 'APPLIED', item_ids: ['second'], created: [] },
      });
    const success = vi.fn();
    const useSubmission = () => useTravelApply(trip.id, trip, plan, check, success);
    const firstView = renderHook(useSubmission, { wrapper });
    await act(async () => {
      expect(await firstView.result.current.apply(preview, ['second'])).toBe('cancelled');
    });
    firstView.unmount();
    const next = renderHook(useSubmission, { wrapper });
    render(<>{next.result.current.notice}</>, { wrapper });
    expect(api).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /Thử lại|Retry/ }));
    await waitFor(() => expect(success).toHaveBeenCalledExactlyOnceWith('WALKING'));
    expect(api.mock.calls[0]).toEqual(api.mock.calls[1]);
    expect(api).toHaveBeenCalledTimes(2);
    expect(check).toHaveBeenCalledOnce();
    expect(
      sessionStorage.getItem(
        'wolfari.dss.apply.' + trip.current_membership.user_id + '.' + trip.id,
      ),
    ).toBeNull();
  });
  it('never checks on mount or sends a draft that only changes notes', async () => {
    const { wrapper } = setup();
    const api = vi.spyOn(dssApi, 'validate');
    const { result } = renderHook(() => useDraftGate(trip.id, plan, zone, undefined, false), {
      wrapper,
    });
    expect(
      await result.current.check({ kind: 'edit', activity, change: { description: 'note' } }),
    ).toBe(true);
    expect(api).not.toHaveBeenCalled();
  });
  it('clears pending verification when the underlying version changes', async () => {
    const { wrapper } = setup();
    const api = vi
      .spyOn(dssApi, 'validate')
      .mockImplementation(
        (_trip, _body, signal) =>
          new Promise<Page>((_ok, reject) =>
            signal?.addEventListener('abort', () => reject(new Error('cancelled'))),
          ),
      );
    const { result, rerender } = renderHook(
      (version: number) =>
        useDraftGate(trip.id, { ...plan, plan_version: version }, zone, undefined, false),
      { wrapper, initialProps: version },
    );
    let answer!: Promise<boolean>;
    act(() => {
      answer = result.current.check({ kind: 'edit', activity, change: times });
    });
    await waitFor(() => expect(api).toHaveBeenCalledOnce());
    rerender(version + 1);
    expect(api.mock.calls[0]?.[2]?.aborted).toBe(true);
    expect(await answer).toBe(false);
    expect(result.current.dialog).toBeNull();
  });
});
