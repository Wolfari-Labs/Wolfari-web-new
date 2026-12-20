import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n';
import { ApiError } from '@/lib/api/client';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import type { PlanConflict } from '../conflict-model';
import { tripDates } from '../itinerary-model';
import { createMockPlanRepository } from '../plan-repository.mock';
import { dssApi, type Page } from './api';
import type { ValidationProps } from './types';
import { acceptPage, extraConflicts } from './validation-model';
import { ValidationPanel, ValidationSummary } from './validation-panel';

const trip = MOCK_TRIPS[0]!;
const dates = tripDates(trip);
const plan = await createMockPlanRepository().get(trip.id);
const [a, b] = [plan.activities[0]!, plan.activities[1]!];
const ids = [a.id, b.id];
const version = plan.plan_version;
const warning = { reason: 'INSUFFICIENT_TRAVEL_TIME', missing_ms: 35 * 60_000, activity_ids: ids };
const overlap = { reason: 'OVERLAP', activity_ids: ids };
const page = (patch: Partial<Page> = {}): Page => ({
  validation_id: 'validation',
  base_plan_version: version,
  candidate_hash: 'candidate',
  evidence_hash: 'evidence',
  result_hash: 'result',
  expires_at: new Date(Date.now() + 600_000).toISOString(),
  has_more: false,
  next_cursor: null,
  warnings: [warning],
  total_warnings: 1,
  unchecked_legs: 0,
  travel_check: 'CHECKED',
  provider_evidence: [],
  ...patch,
});
const note = (kind: PlanConflict['kind'], activity_ids = ids): PlanConflict => ({
  kind,
  activity_ids,
  plan_date: dates[0]!,
  planned_seconds: 13 * 3600,
  overlap_seconds: 10,
  travel_seconds: 2700,
  gap_seconds: 600,
});
function mount(overrides: Partial<ValidationProps> = {}) {
  const client = new QueryClient();
  const props: ValidationProps = {
    plan,
    trip,
    tripId: trip.id,
    dates,
    initialDate: dates[0]!,
    mode: undefined,
    onClose: vi.fn(),
    onActivity: vi.fn(),
    onOptimize: vi.fn(),
    conflicts: [],
    ...overrides,
  };
  const view = (value: ValidationProps) => (
    <QueryClientProvider client={client}>
      <ValidationPanel {...value} />
    </QueryClientProvider>
  );
  const { rerender, unmount } = render(view(props));
  return {
    props,
    client,
    unmount,
    update: (patch: Partial<ValidationProps>) => rerender(view({ ...props, ...patch })),
    user: userEvent.setup(),
  };
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('manual itinerary checks', () => {
  it('sends one explicit request, allows opening or editing a visit and keeps the selected day', async () => {
    const check = vi.spyOn(dssApi, 'validate').mockResolvedValue(page());
    const { props, user } = mount();
    expect(check).not.toHaveBeenCalled();
    await user.selectOptions(screen.getByLabelText('Cách di chuyển'), 'WALKING');
    expect(check).not.toHaveBeenCalled();
    await user.click(button('Kiểm tra lịch'));
    expect(await screen.findByText('Thiếu 35 phút di chuyển.')).toBeInTheDocument();
    expect(check).toHaveBeenCalledExactlyOnceWith(
      trip.id,
      {
        dates: [dates[0]],
        expected_plan_version: version,
        page_size: 200,
        travel_mode: 'WALKING',
      },
      expect.any(AbortSignal),
    );
    await user.click(button(new RegExp('^' + a.title)));
    expect(props.onActivity).toHaveBeenCalledWith(a.id, false, 'WALKING');
    await user.click(button('Sửa ' + b.title));
    expect(props.onActivity).toHaveBeenCalledWith(b.id, true, 'WALKING');
    await user.click(button('Gợi ý thứ tự mới'));
    expect(props.onOptimize).toHaveBeenCalledWith(dates[0], 'WALKING');
  });
  it('does not default to driving, keeps saved-only rules and never implies unchecked travel is safe', async () => {
    const check = vi.spyOn(dssApi, 'validate').mockResolvedValue(
      page({
        warnings: [overlap],
        travel_check: 'UNCHECKED',
        unchecked_legs: 2,
        degradation_reason: 'TRAVEL_MODE_NOT_PROVIDED',
      }),
    );
    const { user } = mount({
      plan: { ...plan, permissions: { ...plan.permissions, can_edit: false } },
      conflicts: [
        note('OVERLAP', [b.id, a.id]),
        note('LONG_DAY'),
        note('PAST_MIDNIGHT', [a.id]),
        note('TIGHT_TRANSFER'),
      ],
    });
    await user.selectOptions(screen.getByLabelText('Ngày cần kiểm tra'), '');
    await user.click(button('Kiểm tra lịch'));
    expect(await screen.findByText(/Còn 2 chặng/)).toBeInTheDocument();
    expect(screen.getByText(/Chọn phương tiện/)).toBeInTheDocument();
    expect(check.mock.calls[0]?.[1]).toEqual({
      dates,
      page_size: 200,
      expected_plan_version: version,
    });
    expect(screen.getAllByText('Hai hoạt động trùng giờ.')).toHaveLength(1);
    expect(screen.getByText(/Ngày này đã kín/)).toBeInTheDocument();
    expect(screen.getByText(/Kéo sang sau nửa đêm/)).toBeInTheDocument();
    expect(screen.queryByText(/đi xe mất/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Sửa / })).toBeNull();
  });
  it('starts with the visible date, sends non-contiguous days in calendar order and discards an obsolete response', async () => {
    let resolve!: (page: Page) => void;
    const check = vi
      .spyOn(dssApi, 'validate')
      .mockReturnValueOnce(
        new Promise((done) => {
          resolve = done;
        }),
      )
      .mockResolvedValue(page());
    const { user } = mount({ initialDate: dates[2]!, mode: 'CYCLING' });
    await user.selectOptions(screen.getByLabelText('Ngày cần kiểm tra'), 'custom');
    const first = screen.getByRole('checkbox', { name: /^Ngày 1 / });
    const third = screen.getByRole('checkbox', { name: /^Ngày 3 / });
    expect(first).not.toBeChecked();
    expect(third).toBeChecked();
    await user.click(third);
    expect(button('Kiểm tra lịch')).toBeDisabled();
    await user.click(third);
    await user.click(first);
    expect(check).not.toHaveBeenCalled();
    await user.click(button('Kiểm tra lịch'));
    expect(check.mock.calls[0]?.[1]).toEqual({
      dates: [dates[0], dates[2]],
      expected_plan_version: version,
      page_size: 200,
      travel_mode: 'CYCLING',
    });
    await user.click(third);
    expect(check.mock.calls[0]?.[2]?.aborted).toBe(true);
    await act(async () => resolve(page()));
    expect(screen.queryByText(/Thiếu 35 phút/)).toBeNull();
    await user.click(button('Kiểm tra lịch'));
    expect(await screen.findByText(/Thiếu 35 phút/)).toBeInTheDocument();
    await user.click(third);
    expect(screen.queryByText(/Thiếu 35 phút/)).toBeNull();
  });
  it('paginates only on demand and goes back to the first page without rechecking the Plan', async () => {
    const first = page({
      warnings: [overlap],
      total_warnings: 2,
      has_more: true,
      next_cursor: 'next',
    });
    const second = { ...first, has_more: false, next_cursor: null, warnings: [warning] };
    const check = vi
      .spyOn(dssApi, 'validate')
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const { user } = mount({ mode: 'CYCLING' });
    await user.click(button('Kiểm tra lịch'));
    expect(await screen.findByText('Đang hiển thị 1–1/2')).toBeInTheDocument();
    await user.click(button('Trang sau'));
    expect(await screen.findByText('Thiếu 35 phút di chuyển.')).toBeInTheDocument();
    expect(check.mock.calls[1]?.[1]).toEqual({
      validation_id: first.validation_id,
      cursor: 'next',
      expected_plan_version: version,
    });
    expect(screen.queryByText('Hai hoạt động trùng giờ.')).toBeNull();
    await user.click(button('Trang trước'));
    expect(await screen.findByText('Hai hoạt động trùng giờ.')).toBeInTheDocument();
    expect(check).toHaveBeenCalledTimes(2);
  });
  it('caps rendering before any request for another page', async () => {
    const check = vi.spyOn(dssApi, 'validate').mockResolvedValue(
      page({
        warnings: Array.from({ length: 200 }, () => overlap),
        total_warnings: 124750,
        has_more: true,
        next_cursor: 'more',
      }),
    );
    const { user } = mount();
    await user.click(button('Kiểm tra lịch'));
    expect(await screen.findByText('Đang hiển thị 1–20/124750')).toBeInTheDocument();
    await user.click(button(/Xem thêm cảnh báo/));
    expect(screen.getAllByText('Hai hoạt động trùng giờ.')).toHaveLength(40);
    expect(check).toHaveBeenCalledTimes(1);
  });
  it('aborts stale responses on scope change and clears results on version or actor change', async () => {
    let respond!: (value: Page) => void;
    const check = vi
      .spyOn(dssApi, 'validate')
      .mockReturnValueOnce(
        new Promise((resolve) => {
          respond = resolve;
        }),
      )
      .mockResolvedValue(page());
    const { user, update } = mount();
    await user.click(button('Kiểm tra lịch'));
    await user.selectOptions(screen.getByLabelText('Ngày cần kiểm tra'), dates[1]!);
    expect(check.mock.calls[0]?.[2]?.aborted).toBe(true);
    await act(async () => respond(page()));
    expect(screen.queryByText(/Thiếu 35 phút/)).toBeNull();
    await user.click(button('Kiểm tra lịch'));
    await screen.findByText(/Thiếu 35 phút/);
    update({
      trip: { ...trip, current_membership: { ...trip.current_membership, user_id: 'other' } },
    });
    expect(screen.queryByText(/Thiếu 35 phút/)).toBeNull();
    await user.click(button('Kiểm tra lịch'));
    await screen.findByText(/Thiếu 35 phút/);
    update({ plan: { ...plan, plan_version: version + 1 } });
    expect(screen.queryByText(/Thiếu 35 phút/)).toBeNull();
  });
  it.each([
    [400, 'INVALID_ARGUMENT', /Yêu cầu kiểm tra chưa hợp lệ/],
    [401, 'UNAUTHENTICATED', /Không thể truy cập/],
    [404, 'RESOURCE_NOT_FOUND', /Không thể truy cập/],
    [409, 'STATE_CONFLICT', /hết hạn/],
    [409, 'VERSION_CONFLICT', /Lịch đã thay đổi/],
    [422, 'DSS_SCOPE_TOO_LARGE', /500 hoạt động/],
    [403, 'PERMISSION_DENIED', /Không thể truy cập/],
    [503, 'SERVICE_UNAVAILABLE', /Chưa kiểm tra được lịch/],
  ] as const)('handles %s %s without a silent retry', async (status, code, message) => {
    const check = vi.spyOn(dssApi, 'validate').mockRejectedValue(new ApiError({ status, code }));
    const { user } = mount();
    await user.click(button('Kiểm tra lịch'));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(check).toHaveBeenCalledTimes(1);
  });
  it('honours the server retry delay even if the selected day changes', async () => {
    const check = vi
      .spyOn(dssApi, 'validate')
      .mockRejectedValue(
        new ApiError({ status: 429, code: 'RESOURCE_EXHAUSTED', retryAfterSeconds: 9 }),
      );
    const { user } = mount();
    await user.click(button('Kiểm tra lịch'));
    expect(await screen.findByRole('alert')).toHaveTextContent('9 giây');
    await user.selectOptions(screen.getByLabelText('Ngày cần kiểm tra'), dates[1]!);
    expect(button('Kiểm tra lại')).toBeDisabled();
    expect(check).toHaveBeenCalledTimes(1);
  });
  it('drops malformed, expired and foreign snapshots without exposing identifiers', async () => {
    vi.spyOn(dssApi, 'validate')
      .mockResolvedValueOnce(page({ warnings: [{ ...overlap, activity_ids: ['private-id'] }] }))
      .mockResolvedValueOnce(page({ expires_at: new Date(0).toISOString() }));
    const { user } = mount();
    await user.click(button('Kiểm tra lịch'));
    expect(await screen.findByRole('alert')).toHaveTextContent('không khớp');
    expect(screen.queryByText(/private-id/)).toBeNull();
    await user.click(button('Kiểm tra lại'));
    expect(await screen.findByRole('alert')).toHaveTextContent('hết hạn');
    expect(screen.queryByText(/Thiếu 35 phút/)).toBeNull();
  });
});

describe('warning integrity and draft copy', () => {
  it('does not give an all-clear when there are no warnings but the route evidence is simulated', () => {
    const report = page({
      warnings: [],
      total_warnings: 0,
      provider_evidence: [
        {
          id: 'fixture',
          source: 'OSRM',
          record_id: 'private',
          attribution: null,
          license: null,
          fetched_at: null,
          revision: null,
          stale: null,
          is_mock: true,
        },
      ],
    });
    render(<ValidationSummary plan={plan} page={report} timeZone={trip.timezone} />);
    expect(screen.getByText('Còn nội dung chưa xác minh được.')).toBeInTheDocument();
    expect(screen.queryByText(/Chưa phát hiện cảnh báo|Đã kiểm tra các chặng/)).toBeNull();
  });
  it('rejects changed evidence, hashes, status, version, totals, expiry or a cursor cycle', () => {
    const first = page({ total_warnings: 3, has_more: true, next_cursor: 'one' });
    const run = acceptPage(first, version)!;
    const second = { ...first, next_cursor: 'two' };
    for (const changed of [
      { validation_id: 'other' },
      { candidate_hash: 'other' },
      { evidence_hash: 'other' },
      { result_hash: 'other' },
      { base_plan_version: version + 1 },
      { expires_at: 'other' },
      { travel_check: 'PARTIAL' as const },
      { total_warnings: 4 },
      { next_cursor: 'one' },
      { has_more: false, next_cursor: null },
    ])
      expect(acceptPage({ ...second, ...changed }, version, run, 1)).toBeNull();
    const next = acceptPage(second, version, run, 1)!;
    expect(acceptPage({ ...second, next_cursor: 'one' }, version, next, 2)).toBeNull();
  });
  it('matches legacy overlap as an unordered pair, and transfers by direction and mode', () => {
    const items = [
      note('OVERLAP', [b.id, a.id]),
      note('TIGHT_TRANSFER'),
      note('TIGHT_TRANSFER', [b.id, a.id]),
      note('LONG_DAY'),
    ];
    const run = acceptPage(page({ warnings: [overlap, warning], total_warnings: 2 }), version)!;
    expect(extraConflicts(items, dates, 'DRIVING', run)).toEqual(items.slice(2));
    expect(extraConflicts(items, dates, 'WALKING', run)).toEqual([items[3]]);
  });
  it('presents unknown draft items, mock and stale sources in English without leaking internal codes', async () => {
    await i18n.changeLanguage('en');
    const value = page({
      warnings: [{ reason: 'NEW_INTERNAL_REASON', activity_ids: ['candidate-id', b.id] }],
      travel_check: 'PARTIAL',
      unchecked_legs: 1,
      provider_evidence: [
        {
          id: 'row',
          source: 'OSRM',
          attribution: 'OpenStreetMap',
          record_id: 'private',
          license: null,
          fetched_at: new Date(0).toISOString(),
          revision: null,
          is_mock: true,
          stale: true,
        },
      ],
    });
    render(<ValidationSummary plan={plan} page={value} timeZone={trip.timezone} />);
    expect(screen.getByText('New activity')).toBeInTheDocument();
    expect(screen.getByText('Travel times partially checked.')).toBeInTheDocument();
    expect(screen.getByText(/OSRM.*Out of date.*Simulated/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/NEW_INTERNAL_REASON|candidate-id|private/);
  });
});
