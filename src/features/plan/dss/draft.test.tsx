import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import '@/i18n';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { tripKeys } from '@/features/trips/queries';
import { createMockPlanRepository } from '../plan-repository.mock';
import { planKeys } from '../queries';
import { draftReview, type Draft } from './draft';
import { useDraftGate } from './save-check';
import { dssApi, type Page } from './api';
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
const review = (draft: Draft) => draftReview(draft, plan, zone, undefined, 'candidate');
afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});
describe('travel drafts', () => {
  it('asks nothing about changes that leave no times to compare', () => {
    expect(
      review({ kind: 'edit', activity, change: { description: 'note', title: 'New' } }),
    ).toEqual({ skip: true });
    for (const change of [
      { selectedLocationId: 'unrelated' },
      { startsAt: null, endsAt: null },
      { scheduledDate: '2026-12-22' },
    ])
      expect(review({ kind: 'edit', activity, change })).toEqual({ skip: true });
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
      skip: true,
    });
    expect(review({ kind: 'create', input: { ...input, startsAt: null, endsAt: null } })).toEqual({
      skip: true,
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
    // Without a time there is nothing to compare, so nobody is asked anything.
    const free = { scheduledDate: '2026-12-22', startsAt: null, endsAt: null };
    expect(
      review({
        kind: 'shift',
        shifts: [{ id: activity.id, change: free }, shift],
        day: '2026-12-22',
      }),
    ).toEqual({ skip: true });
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

describe('the check before saving', () => {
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

  const page = (patch: Partial<Page> = {}) =>
    ({
      base_plan_version: version,
      expires_at: new Date(Date.now() + 600_000).toISOString(),
      travel_check: 'PARTIAL',
      unchecked_legs: 2,
      total_warnings: 0,
      warnings: [],
      ...patch,
    }) as Page;
  const edit = { kind: 'edit', activity, change: times } as const;

  it('stays quiet when nothing clashes, even if some journeys could not be checked', async () => {
    const { wrapper } = setup();
    const elsewhere = { reason: 'OVERLAP', activity_ids: ['another', 'one'] };
    vi.spyOn(dssApi, 'validate').mockResolvedValue(
      page({ total_warnings: 1, warnings: [elsewhere] }),
    );
    const { result } = renderHook(() => useDraftGate(trip.id, plan, zone, undefined, false), {
      wrapper,
    });
    await act(async () => expect(await result.current.check(edit)).toBe(true));
    expect(result.current.dialog).toBeNull();
  });

  it('says what does not fit in plain words and lets the group decide', async () => {
    const { wrapper } = setup();
    vi.spyOn(dssApi, 'validate').mockResolvedValue(
      page({
        total_warnings: 2,
        warnings: [
          { reason: 'OVERLAP', activity_ids: [activity.id, other.id] },
          {
            reason: 'INSUFFICIENT_TRAVEL_TIME',
            activity_ids: [activity.id, 'new'],
            missing_ms: 61_000,
          },
        ],
      }),
    );
    const { result } = renderHook(() => useDraftGate(trip.id, plan, zone, undefined, false), {
      wrapper,
    });
    let answer!: Promise<boolean>;
    act(() => {
      answer = result.current.check(edit);
    });
    await waitFor(() => expect(result.current.dialog).not.toBeNull());
    render(<>{result.current.dialog}</>, { wrapper });
    const title = `“${activity.title}”`;
    expect(screen.getByText('Có 2 chỗ chưa khớp giờ:')).toBeInTheDocument();
    expect(screen.getByText(`${title} và ${title} trùng giờ.`)).toBeInTheDocument();
    expect(screen.getByText(`Từ ${title} đến Hoạt động mới còn thiếu 2 phút.`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Vẫn lưu' }));
    expect(await answer).toBe(true);
  });
});
