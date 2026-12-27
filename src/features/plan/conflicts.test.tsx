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
import { openActivity } from '@/test/itinerary';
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
    renderAt(`/app/trips/${trip.id}/itinerary`, plan);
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
    renderAt(`/app/trips/${trip.id}/itinerary`, plan);
    expect(await screen.findByText(/Chưa kiểm tra được xung đột lịch trình/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /chưa khớp giờ/ })).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('warns even when there are no known conflicts but travel was unavailable', async () => {
    const plan = createMockPlanRepository();
    const { plan_version } = await plan.get(trip.id);
    const read = vi
      .spyOn(plan, 'conflicts')
      .mockResolvedValue({ plan_version, travel_checked: false, items: [] });
    renderAt(`/app/trips/${trip.id}/itinerary`, plan);
    expect(await screen.findByText(/Chưa kiểm tra được thời gian di chuyển/)).toBeInTheDocument();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('warns about a clash and a tight transfer on the day they happen', async () => {
    const user = renderAt(`/app/trips/${trip.id}/itinerary`);
    const days = await screen.findByRole('group', { name: 'Chọn ngày' });
    const busy = await within(days).findByRole('button', {
      name: 'Thứ Hai, 21/12, 2 chỗ chưa khớp giờ',
    });
    // The first day has nothing to flag.
    expect(screen.getByRole('heading', { name: 'Chủ Nhật, 20/12' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xem cách sửa/ })).not.toBeInTheDocument();
    await user.click(busy);
    expect(
      await screen.findByRole('button', { name: /^2 chỗ chưa khớp giờ.*Xem cách sửa/ }),
    ).toBeInTheDocument();

    const lunch = await openActivity(user, 'Ăn trưa hải sản');
    expect(
      within(lunch).getByText('Trùng giờ với “Cáp treo lên Bà Nà” (13:00–15:00)'),
    ).toBeInTheDocument();
    const breakfast = await openActivity(user, 'Ăn sáng trên đỉnh Bà Nà');
    expect(
      within(breakfast).getByText(/^Chỉ còn 20 phút để đi từ “Tắm biển sớm”, đi xe mất khoảng/),
    ).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Mọi thứ trong chuyến đi' });
    expect(
      await within(nav).findByRole('link', { name: /Lịch trình.*2 cảnh báo lịch trình/ }),
    ).toBeInTheDocument();
  });

  it('fixes the clashes of a day one by one, each with a single tap', async () => {
    const plan = createMockPlanRepository();
    const user = renderAt(`/app/trips/${trip.id}/itinerary?day=2026-12-21`, plan);
    await user.click(await screen.findByRole('button', { name: /Xem cách sửa/ }));
    const card = () => screen.getByRole('region', { name: 'Sửa giờ chưa khớp' });
    // The swim ends at 8:00, the journey takes about an hour and breakfast starts at 8:20.
    expect(
      within(card()).getByRole('heading', { name: 'Không kịp giờ “Ăn sáng trên đỉnh Bà Nà”' }),
    ).toHaveFocus();
    expect(within(card()).getByText('Chỗ 1 trong 2')).toBeInTheDocument();
    await user.click(
      within(card()).getByRole('button', { name: 'Dời “Ăn sáng trên đỉnh Bà Nà” sang 09:00' }),
    );

    expect(
      await screen.findByRole('heading', { name: 'Hai hoạt động trùng giờ' }),
    ).toBeInTheDocument();
    expect(within(card()).getByText('Chỗ 2 trong 2')).toBeInTheDocument();
    await user.click(within(card()).getByRole('button', { name: /^Dời “.+” sang \d\d:\d\d$/ }));

    expect(await screen.findByText('Giờ trong ngày đã khớp.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Sửa giờ chưa khớp' })).not.toBeInTheDocument();
    expect(
      (await plan.conflicts(trip.id)).items.filter((item) => item.kind !== 'LONG_DAY'),
    ).toEqual([]);
  });

  it('closes back to its notice, and offers to pick another time by hand', async () => {
    const user = renderAt(`/app/trips/${trip.id}/itinerary?day=2026-12-21`);
    await user.click(await screen.findByRole('button', { name: /Xem cách sửa/ }));
    await user.click(screen.getByRole('button', { name: 'Đóng phần sửa giờ' }));
    expect(await screen.findByRole('button', { name: /Xem cách sửa/ })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: /Xem cách sửa/ }));
    await user.click(screen.getByRole('button', { name: 'Tự chọn giờ khác' }));
    expect(
      await screen.findByRole('form', { name: 'Sửa hoạt động Ăn sáng trên đỉnh Bà Nà' }),
    ).toBeInTheDocument();
  });

  it('warns before saving an activity at a busy time, but still saves it', async () => {
    const user = renderAt(`/app/trips/${trip.id}/itinerary?day=2026-12-21`);
    await user.click(await screen.findByRole('button', { name: 'Thêm hoạt động' }));
    const form = screen.getByRole('form', { name: 'Thêm hoạt động cho ngày 2026-12-21' });
    await user.type(within(form).getByRole('textbox', { name: 'Cả nhóm làm gì?' }), 'Mua vé');
    fireEvent.change(within(form).getByLabelText('Từ'), { target: { value: '13:30' } });
    expect(
      within(form).getByText(
        'Giờ này trùng với “Cáp treo lên Bà Nà” (13:00–15:00). Bạn vẫn lưu được.',
      ),
    ).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Lưu hoạt động' }));
    expect(await screen.findByText('Mua vé')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Thứ Hai, 21/12, 4 chỗ chưa khớp giờ' }),
    ).toBeInTheDocument();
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
