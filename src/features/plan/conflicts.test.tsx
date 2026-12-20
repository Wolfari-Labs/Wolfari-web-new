import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { typeDate } from '@/test/dates';
import { detectConflicts, overlapsWith } from './conflict-model';
import { createMockPlanRepository } from './plan-repository.mock';
import type { Activity } from './plan-repository';

const trip = MOCK_TRIPS[0]!;

function renderAt(
  url: string,
  plan = createMockPlanRepository(),
  trips = createMockTripsRepository(),
) {
  window.history.pushState({}, '', url);
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips,
        plan,
        fund: createMockFundRepository(),
        crew: createMockCrewRepository(trips),
        account: createMockAccountRepository(),
        weather: createMockWeatherRepository(),
      }}
    />,
  );
  return userEvent.setup();
}

const activity = (id: string, start: string, end: string): Activity =>
  ({
    id,
    starts_at: `${start}+07:00`,
    ends_at: `${end}+07:00`,
    scheduled_date: null,
    selected_location_id: null,
    position: Number(id),
  }) as Activity;

describe('schedule conflict rules', () => {
  it('checks both sides of midnight, counts only the intersection, and ignores touching endpoints', () => {
    const overnight = activity('1', '2027-07-12T23:00:00', '2027-07-13T01:00:00');
    const inside = activity('2', '2027-07-13T00:15:00', '2027-07-13T00:45:00');
    const next = activity('3', '2027-07-13T01:00:00', '2027-07-13T02:00:00');
    const zone = 'Asia/Ho_Chi_Minh';
    expect(
      detectConflicts([next, inside, overnight], [], zone, () => 0).filter(
        (item) => item.kind === 'OVERLAP',
      ),
    ).toMatchObject([{ plan_date: '2027-07-13', activity_ids: ['1', '2'], overlap_seconds: 1800 }]);
    expect(
      overlapsWith([overnight, next], '2027-07-13', inside.starts_at!, inside.ends_at!, zone),
    ).toEqual([overnight]);
    expect(
      overlapsWith([inside, next], '2027-07-12', overnight.starts_at!, overnight.ends_at!, zone),
    ).toEqual([inside]);
  });

  it('matches the server: overlaps, long days and past midnight', () => {
    const conflicts = detectConflicts(
      [
        activity('1', '2027-07-12T06:00:00', '2027-07-12T12:00:00'),
        activity('2', '2027-07-12T11:00:00', '2027-07-12T15:00:00'),
        activity('3', '2027-07-12T16:00:00', '2027-07-12T20:00:00'),
        activity('4', '2027-07-12T22:00:00', '2027-07-13T01:00:00'),
      ],
      [],
      'Asia/Ho_Chi_Minh',
      () => 0,
    );
    expect(conflicts.map((conflict) => [conflict.kind, conflict.activity_ids])).toEqual([
      ['OVERLAP', ['1', '2']],
      ['PAST_MIDNIGHT', ['4']],
      ['LONG_DAY', ['1', '2', '3', '4']],
    ]);
  });
});

describe('schedule conflicts in the itinerary', () => {
  it.each([404, 503])('still allows editing when the conflicts API returns %i', async (status) => {
    const plan = createMockPlanRepository();
    const read = vi
      .spyOn(plan, 'conflicts')
      .mockRejectedValue(new ApiError({ status, code: 'UNAVAILABLE' }));
    renderAt(`/app/trips/${trip.id}/itinerary?view=days`, plan);
    expect(await screen.findByText(/Chưa kiểm tra được xung đột lịch trình/)).toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button', { name: 'Thêm hoạt động' })[0]).toBeEnabled();
  });

  it('does not display a stale conflict against a new plan', async () => {
    const plan = createMockPlanRepository();
    const prior = await plan.conflicts(trip.id);
    const read = vi
      .spyOn(plan, 'conflicts')
      .mockResolvedValue({ ...prior, plan_version: prior.plan_version - 1 });
    renderAt(`/app/trips/${trip.id}/itinerary?view=days`, plan);
    expect(await screen.findByText(/Chưa kiểm tra được xung đột lịch trình/)).toBeInTheDocument();
    expect(screen.queryByText(/chỗ trong lịch trình cần xem lại/)).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('warns even when there are no known conflicts but travel was unavailable', async () => {
    const plan = createMockPlanRepository();
    const { plan_version } = await plan.get(trip.id);
    const read = vi
      .spyOn(plan, 'conflicts')
      .mockResolvedValue({ plan_version, travel_checked: false, items: [] });
    renderAt(`/app/trips/${trip.id}/itinerary?view=days`, plan);
    expect(await screen.findByText(/Chưa kiểm tra được thời gian di chuyển/)).toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('warns about a clash and a tight transfer on the day they happen', async () => {
    renderAt(`/app/trips/${trip.id}/itinerary?view=days`);
    expect(await screen.findByText('2 chỗ trong lịch trình cần xem lại')).toBeInTheDocument();

    const day = await screen.findByRole('listitem', { name: /21 tháng 12/i });
    expect(within(day).getByText('2 cảnh báo')).toBeInTheDocument();
    const lunch = within(day).getByText('Ăn trưa hải sản').closest('li') as HTMLElement;
    expect(
      within(lunch).getByText('Trùng giờ với “Cáp treo lên Bà Nà” (13:00–15:00)'),
    ).toBeInTheDocument();
    const breakfast = within(day).getByText('Ăn sáng trên đỉnh Bà Nà').closest('li') as HTMLElement;
    expect(
      within(breakfast).getByText(/^Chỉ còn 20 phút để đi từ “Tắm biển sớm”, đi xe mất khoảng/),
    ).toBeInTheDocument();
    // The day before has nothing to flag.
    const first = screen.getByRole('listitem', { name: /20 tháng 12/i });
    expect(within(first).queryByText(/cảnh báo/)).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Mọi thứ trong chuyến đi' });
    expect(
      await within(nav).findByRole('link', { name: /Lịch trình.*2 cảnh báo lịch trình/ }),
    ).toBeInTheDocument();
  });

  it('warns before saving an activity at a busy time, but still saves it', async () => {
    const user = renderAt(`/app/trips/${trip.id}/itinerary?view=days`);
    const day = await screen.findByRole('listitem', { name: /21 tháng 12/i });
    await user.click(within(day).getByRole('button', { name: 'Thêm hoạt động' }));
    await user.type(within(day).getByRole('textbox', { name: 'Tên hoạt động' }), 'Mua vé');
    fireEvent.change(within(day).getByLabelText('Giờ bắt đầu (không bắt buộc)'), {
      target: { value: '13:30' },
    });
    expect(
      within(day).getByText(
        'Giờ này trùng với “Cáp treo lên Bà Nà” (13:00–15:00). Bạn vẫn lưu được.',
      ),
    ).toBeInTheDocument();
    await user.click(within(day).getByRole('button', { name: 'Thêm' }));
    expect(await within(day).findByText('Mua vé')).toBeInTheDocument();
    expect(await screen.findByText('4 chỗ trong lịch trình cần xem lại')).toBeInTheDocument();
  });
});

describe('trip date clashes', () => {
  it('keeps Save available with a useful notice on a Gateway that lacks the date filters', async () => {
    const trips = createMockTripsRepository();
    const list = trips.list.bind(trips);
    const read = vi.spyOn(trips, 'list').mockImplementation((options) => {
      if (options?.overlaps)
        return Promise.reject(new ApiError({ status: 400, code: 'VALIDATION_FAILED' }));
      return list(options);
    });
    const user = renderAt('/app', createMockPlanRepository(), trips);
    await user.click(await screen.findByRole('button', { name: 'Tạo chuyến đi' }));
    const dialog = await screen.findByRole('dialog');
    await typeDate(user, dialog, 'Ngày đi', '2027-01-31');
    await typeDate(user, dialog, 'Ngày về', '2027-01-31');
    expect(await within(dialog).findByText(/Chưa kiểm tra được ngày trùng/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Tạo chuyến đi' })).toBeEnabled();
    expect(read.mock.calls.flatMap(([opts]) => (opts?.overlaps ? [opts.overlaps] : []))).toEqual([
      { from: '2027-01-31T00:00:00+07:00', to: '2027-02-01T00:00:00+07:00' },
    ]);
  });

  it('names the trip you already have on the chosen days', async () => {
    const user = renderAt('/app');
    await user.click(await screen.findByRole('button', { name: 'Tạo chuyến đi' }));
    const dialog = await screen.findByRole('dialog');
    // The first day of trip 1, in the trip time zone.
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: trip.timezone }).format(
      new Date(trip.start_at),
    );
    await typeDate(user, dialog, 'Ngày đi', day);
    expect(within(dialog).queryByRole('status')).not.toBeInTheDocument();
    await typeDate(user, dialog, 'Ngày về', day);
    expect(
      await within(dialog).findByText(new RegExp(`Bạn đang có chuyến “${trip.name}”`)),
    ).toBeInTheDocument();
  });
});
