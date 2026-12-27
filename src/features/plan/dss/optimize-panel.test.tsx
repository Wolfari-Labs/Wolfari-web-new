import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import i18n from '@/i18n';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { tripDates } from '../itinerary-model';
import { createMockPlanRepository } from '../plan-repository.mock';
import { dssApi, type Preview, type PreviewRequest } from './api';
import { makeDay, newVisit, optimizeRequest, regions, type Options } from './optimize-model';
import { OptimizePanel } from './optimize-panel';
import type { OptimizeProps } from './types';

const trip = MOCK_TRIPS[0]!;
const dates = tripDates(trip),
  date = dates[0]!;
const plan = await createMockPlanRepository().get(trip.id);
const a = plan.activities[0]!;
const place = plan.selected_locations[0]!;
const visit = (key: string) =>
  newVisit({ intent: 'CREATE_ACTIVITY', selected_location_id: place.id, occurrence_key: key });
const form = (): Options => ({
  mode: 'WALKING',
  applyMode: 'ORDER_ONLY',
  regions: regions.map(([code]) => code),
  days: [{ ...makeDay(date, plan, trip.timezone), windows: [{ from: '08:00', to: '18:00' }] }],
});
function receipt(request: PreviewRequest, patch: Partial<Preview> = {}): Preview {
  const counts = {
    requested: 1,
    scheduled_checked: 0,
    scheduled_conditional: 1,
    retained_fixed: 0,
    unplaced: 0,
  };
  const assessment = {
    completeness: 'COMPLETE',
    feasibility: 'INDETERMINATE',
    scheduled: 1,
    retained_fixed: 0,
    unplaced: 0,
  } as const;
  return {
    id: 'preview-id',
    recommendation_id: 'preview-id',
    trip_id: trip.id,
    type: 'ROUTE_ORDER',
    status: 'PREVIEWED',
    input_plan_version: plan.plan_version,
    base_plan_version: plan.plan_version,
    applied_plan_version: null,
    generated_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 1_800_000).toISOString(),
    input_hash: 'input',
    evidence_hash: 'evidence',
    scope: request,
    counts,
    proposal_assessment: assessment,
    resulting_plan_assessment: assessment,
    search_stop_reason: 'SEARCH_COMPLETED',
    applicable: true,
    can_apply: true,
    provider_evidence: [],
    versions: {
      algorithm: 'v1',
      config: 'v1',
      graph: null,
      profile: null,
      policy: 'v1',
      catalog: 'v1',
      enrichment: 'v1',
    },
    day_results: [
      {
        scheduled_date: date,
        scope_of_check: { requested_ids: [a.id], context_ids: [] },
        counts,
        proposal_assessment: assessment,
        resulting_plan_assessment: assessment,
        outcomes: [
          {
            activity_id: a.id,
            status: 'SCHEDULED_CONDITIONAL',
            timing: {
              starts_at: date + 'T09:00:00+07:00',
              ends_at: date + 'T10:00:00+07:00',
              duration_minutes: 60,
              duration_origin: 'POLICY_ESTIMATE',
              duration_policy_version: 'v1',
            },
          },
        ],
        warnings: [],
        assumptions: [],
        unchecked_constraints: [
          { reason: 'OPENING_HOURS_UNVERIFIED', occurrence_ids: [a.id], evidence_ids: [] },
        ],
        ordered_occurrence_ids: [a.id],
      },
    ],
    apply_groups: [
      {
        item_id: 'a'.repeat(24),
        dates: [date],
        before_order: [a.id],
        resulting_order: [a.id],
        operations: [{ type: 'REORDER', activity_ids: [a.id] }],
      },
    ],
    ...patch,
  };
}
function mount(overrides: Partial<OptimizeProps> = {}) {
  const client = new QueryClient();
  const props: OptimizeProps = {
    tripId: trip.id,
    trip,
    plan,
    dates,
    initialDate: date,
    mode: 'WALKING',
    onApply: vi.fn().mockResolvedValue('cancelled'),
    onCompare: vi.fn(),
    onClose: vi.fn(),
    busy: false,
    ...overrides,
  };
  const draw = (next: OptimizeProps) => (
    <QueryClientProvider client={client}>
      <OptimizePanel {...next} />
    </QueryClientProvider>
  );
  const view = render(draw(props));
  return {
    user: userEvent.setup(),
    props,
    update: (patch: Partial<OptimizeProps>) => view.rerender(draw({ ...props, ...patch })),
    unmount: view.unmount,
  };
}
const button = (name: RegExp) => screen.getByRole('button', { name });
function clocks(from = '08:00', to = '18:00') {
  const inputs = screen.getAllByPlaceholderText('--:--');
  fireEvent.change(inputs[0]!, { target: { value: from } });
  fireEvent.change(inputs[1]!, { target: { value: to } });
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
describe('route order scope', () => {
  it('keeps distinct visits and anchors separate from saved activity IDs and locks timed activities by default', () => {
    const f = form(),
      day = f.days[0]!;
    day.start = place.id;
    day.end = place.id;
    day.visits.push(visit('one'), { ...visit('two'), minutes: '32' });
    const result = optimizeRequest(f, plan, trip);
    expect(result).toMatchObject({
      request: {
        expected_plan_version: plan.plan_version,
        days: [
          {
            start_anchor: { selected_location_id: place.id },
            end_anchor: { selected_location_id: place.id },
            movable_activity_ids: [],
            available_windows: [
              { starts_at: date + 'T01:00:00.000Z', ends_at: date + 'T11:00:00.000Z' },
            ],
            duration_overrides: [{ occurrence: visit('two').ref, minutes: 32 }],
          },
        ],
      },
    });
    if (!('request' in result)) throw Error('Unexpected rejection');
    expect(result.request.region_codes).toBeUndefined();
    expect(result.request.days[0]?.requested.slice(-2)).toEqual([
      visit('one').ref,
      visit('two').ref,
    ]);
    day.visits[0]!.movable = true;
    expect(optimizeRequest({ ...f, applyMode: 'ORDER_AND_TIME' }, plan, trip)).toMatchObject({
      request: { days: [{ movable_activity_ids: [a.id] }] },
    });
  });
  it('requires a travel mode and explicit non-overlapping hours inside the trip, including DST gaps', () => {
    const f = form(),
      day = f.days[0]!;
    expect(optimizeRequest({ ...f, mode: undefined }, plan, trip)).toEqual({ issue: 'mode' });
    expect(optimizeRequest({ ...f, regions: [] }, plan, trip)).toEqual({ issue: 'region' });
    expect(optimizeRequest(f, plan, { ...trip, start_at: date + 'T09:00:00+07:00' })).toEqual({
      issue: 'outside',
      date,
    });
    day.windows.push({ from: '17:00', to: '19:00' });
    expect(optimizeRequest(f, plan, trip)).toEqual({ issue: 'overlap', date });
    day.windows = [{ from: '09:00', to: '00:00' }];
    expect(optimizeRequest(f, plan, trip)).toMatchObject({
      request: { days: [{ available_windows: [{ ends_at: date + 'T17:00:00.000Z' }] }] },
    });
    day.date = '2027-03-14';
    day.windows = [{ from: '02:30', to: '05:00' }];
    expect(optimizeRequest(f, plan, { ...trip, timezone: 'America/New_York' })).toEqual({
      issue: 'window',
      date: day.date,
    });
  });
  it('rejects duplicate visits, more than 50 per date or 100 in total and non-positive overrides', () => {
    const f = form(),
      day = f.days[0]!;
    day.visits = [visit('x'), visit('x')];
    expect(optimizeRequest(f, plan, trip)).toMatchObject({ issue: 'changed' });
    day.visits = [{ ...visit('x'), minutes: '0' }];
    expect(optimizeRequest(f, plan, trip)).toMatchObject({ issue: 'duration' });
    day.visits = Array.from({ length: 51 }, (_, i) => visit(String(i)));
    expect(optimizeRequest(f, plan, trip)).toMatchObject({ issue: 'capacity' });
    f.days = dates.slice(0, 3).map((d) => ({
      ...day,
      date: d,
      visits: Array.from({ length: 34 }, (_, i) => visit(d + i)),
    }));
    expect(optimizeRequest(f, plan, trip)).toEqual({ issue: 'total' });
  });
});
describe('OptimizePanel', () => {
  it('picks the free hours on the wheels, going from the start to the end of the same window', async () => {
    const api = vi
      .spyOn(dssApi, 'preview')
      .mockImplementation(async (_, request) => receipt(request));
    const { user } = mount();
    await user.click(button(/Thêm khung giờ/));
    const box = (index: number) => screen.getAllByPlaceholderText('--:--')[index]!;
    const pick = async (index: number, clock: string) => {
      fireEvent.change(box(index), { target: { value: clock } });
      await user.click(button(/^Xong$/));
    };
    await pick(0, '08:00');
    await waitFor(() => expect(box(1)).toHaveFocus());
    await pick(1, '12:00');
    await pick(2, '13:30');
    await waitFor(() => expect(box(3)).toHaveFocus());
    await pick(3, '00:00');

    await user.click(button(/Xem trước đề xuất/));
    expect(api.mock.calls[0]![1].days[0]!.available_windows).toEqual([
      { starts_at: date + 'T01:00:00.000Z', ends_at: date + 'T05:00:00.000Z' },
      { starts_at: date + 'T06:30:00.000Z', ends_at: date + 'T17:00:00.000Z' },
    ]);
  });
  it('only previews on demand, compares whole groups and preserves the form on refresh', async () => {
    const api = vi
      .spyOn(dssApi, 'preview')
      .mockImplementation(async (_, request) => receipt(request));
    const { user, props } = mount({ onApply: vi.fn().mockResolvedValue('refresh') });
    expect(api).not.toHaveBeenCalled();
    await user.click(button(/Xem trước đề xuất/));
    expect(screen.getByRole('alert')).toHaveTextContent('Nhập giờ');
    expect(api).not.toHaveBeenCalled();
    clocks();
    await user.selectOptions(screen.getByRole('combobox', { name: /Điểm đã lưu/ }), place.id);
    await user.click(button(/Thêm lượt/));
    await user.click(button(/Thêm lượt/));
    await user.click(button(/Xem trước đề xuất/));
    expect(await screen.findByText('Bản xem trước')).toBeVisible();
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0]![1].apply_mode).toBe('ORDER_AND_TIME');
    const day = api.mock.calls[0]![1].days[0]!;
    expect(day.movable_activity_ids).toEqual([]);
    expect(day.requested.slice(-2)).toEqual([
      expect.objectContaining({ selected_location_id: place.id }),
      expect.objectContaining({ selected_location_id: place.id }),
    ]);
    expect(day.requested.at(-1)).not.toEqual(day.requested.at(-2));
    expect(screen.getByText('Chưa xác minh được giờ mở cửa.')).toBeVisible();
    expect(props.onCompare).toHaveBeenLastCalledWith(
      expect.objectContaining({ date, itemIds: ['a'.repeat(24)], side: 'proposed' }),
    );
    await user.click(button(/Bản đồ hiện tại/));
    expect(props.onCompare).toHaveBeenLastCalledWith(expect.objectContaining({ side: 'current' }));
    await user.click(screen.getByRole('checkbox'));
    expect(button(/Áp dụng nhóm/)).toBeDisabled();
    await user.click(screen.getByRole('checkbox'));
    await user.click(button(/Áp dụng nhóm/));
    expect(props.onApply).toHaveBeenCalledWith(
      expect.objectContaining({ recommendation_id: 'preview-id' }),
      ['a'.repeat(24)],
    );
    expect(screen.getByDisplayValue('08:00')).toBeVisible();
    expect(props.onCompare).toHaveBeenLastCalledWith(null);
  });
  it('allows a viewer to dismiss their own preview without any Apply action', async () => {
    const api = vi.spyOn(dssApi, 'ignore').mockImplementation(async () => ({
      ...receipt({} as PreviewRequest),
      status: 'REJECTED',
      can_apply: false,
    }));
    vi.spyOn(dssApi, 'preview').mockImplementation(async (_, request) =>
      receipt(request, { can_apply: false }),
    );
    const { user, props } = mount({
      plan: { ...plan, permissions: { ...plan.permissions, can_edit: false } },
    });
    clocks();
    await user.click(button(/Xem trước đề xuất/));
    expect(screen.queryByRole('button', { name: /Áp dụng nhóm/ })).toBeNull();
    await user.click(button(/Bỏ qua đề xuất/));
    expect(api).toHaveBeenCalledWith('preview-id');
    expect(props.onClose).toHaveBeenCalledOnce();
    expect(props.onApply).not.toHaveBeenCalled();
  });
  it('cancels a late response when the plan version changes and retains explicit hours', async () => {
    let finish!: (value: Preview) => void;
    const api = vi.spyOn(dssApi, 'preview').mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { user, update, props } = mount();
    clocks();
    await user.click(button(/Xem trước đề xuất/));
    const [, request, signal] = api.mock.calls[0]!;
    update({ plan: { ...plan, plan_version: plan.plan_version + 1 } });
    expect(signal?.aborted).toBe(true);
    await act(async () => finish(receipt(request)));
    expect(screen.queryByText('Bản xem trước')).toBeNull();
    expect(screen.getByDisplayValue('08:00')).toBeVisible();
    expect(props.onCompare).toHaveBeenLastCalledWith(null);
  });
  it('shows a scoped 422 with a way to reduce the selection and supports English', async () => {
    await i18n.changeLanguage('en');
    vi.spyOn(dssApi, 'preview').mockRejectedValue(
      new ApiError({
        status: 422,
        code: 'DSS_SCOPE_TOO_LARGE',
        details: { actual: 512, limit: 500 },
      }),
    );
    const { user } = mount();
    clocks();
    await user.click(button(/Preview suggestion/));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('512/500'));
    expect(screen.getByDisplayValue('08:00')).toBeVisible();
  });
  it('blocks expired receipts, including after the browser resumes', async () => {
    vi.spyOn(dssApi, 'preview').mockImplementation(async (_, request) => receipt(request));
    const { user, props } = mount();
    clocks();
    await user.click(button(/Xem trước đề xuất/));
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1_900_000);
    await user.click(button(/Áp dụng nhóm/));
    expect(props.onApply).not.toHaveBeenCalled();
    expect(button(/Áp dụng nhóm/)).toBeDisabled();
    expect(props.onCompare).toHaveBeenLastCalledWith(null);
  });
});
