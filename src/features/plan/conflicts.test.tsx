import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { typeDate } from '@/test/dates';
import { detectConflicts } from './conflict-model';
import { createMockPlanRepository } from './plan-repository.mock';
import type { Activity } from './plan-repository';

const trip = MOCK_TRIPS[0]!;

function renderAt(url: string) {
  window.history.pushState({}, '', url);
  const trips = createMockTripsRepository();
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips,
        plan: createMockPlanRepository(),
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
