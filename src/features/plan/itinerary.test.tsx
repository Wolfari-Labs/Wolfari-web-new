import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockPlanRepository } from './plan-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { tripDates, zonedInstant } from './itinerary-model';

const trip = MOCK_TRIPS[0]!;

function renderItinerary(search = '') {
  window.history.pushState({}, '', `/app/trips/${trip.id}/itinerary${search}`);
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips: createMockTripsRepository(),
        plan: createMockPlanRepository(),
        fund: createMockFundRepository(),
        crew: createMockCrewRepository(),
        account: createMockAccountRepository(),
        weather: createMockWeatherRepository(),
      }}
    />,
  );
  return userEvent.setup();
}

describe('itinerary model', () => {
  it('lists every trip day and turns wall-clock times into instants in the trip zone', () => {
    expect(tripDates(trip)).toEqual(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23']);
    expect(zonedInstant('2026-12-20', '07:30', 'Asia/Ho_Chi_Minh')).toBe(
      '2026-12-20T00:30:00.000Z',
    );
  });
});

describe('itinerary page', () => {
  it('shows the route in order with legs, and adds a destination from search', async () => {
    const user = renderItinerary();
    const route = await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' });
    const stops = within(route).getAllByRole('listitem');
    expect(stops).toHaveLength(6);
    expect(stops[0]).toHaveTextContent('Chợ Hàn');
    expect(stops[0]).toHaveTextContent('1 hoạt động');
    // Driving legs between consecutive stops.
    expect(await within(stops[1]!).findByText(/km$/)).toBeInTheDocument();
    expect(screen.getByText('4/4 ngày đã lên kế hoạch')).toBeInTheDocument();

    // Suggestions appear while typing; no search button.
    await user.type(screen.getByRole('combobox', { name: 'Tìm điểm đến' }), 'hang mua');
    expect(screen.queryByRole('button', { name: 'Tìm' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: 'Thêm Hang Múa vào lộ trình' }));
    expect(await within(route).findByText('Hang Múa')).toBeInTheDocument();
    expect(within(route).getAllByRole('listitem')).toHaveLength(7);
  });

  it('schedules a place without days straight from the route list', async () => {
    const user = renderItinerary();
    const route = await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' });
    await user.type(screen.getByRole('combobox', { name: 'Tìm điểm đến' }), 'hang mua');
    await user.click(await screen.findByRole('option', { name: 'Thêm Hang Múa vào lộ trình' }));
    // A new place has no day yet: "Xếp ngày" offers the trip's days.
    await user.click(await within(route).findByRole('button', { name: 'Xếp Hang Múa vào ngày' }));
    await user.click(await screen.findByRole('menuitem', { name: /^Ngày 2/ }));

    // The day view opens that day's form with the place already picked.
    const form = await screen.findByRole('form', { name: 'Thêm hoạt động cho ngày 2026-12-21' });
    const place = within(form).getByRole('combobox', { name: 'Địa điểm' });
    expect((place as HTMLSelectElement).selectedOptions[0]).toHaveTextContent('Hang Múa');
    await user.type(within(form).getByRole('textbox'), 'Leo Hang Múa');
    await user.click(within(form).getByRole('button', { name: 'Thêm' }));
    expect(await screen.findByText('Leo Hang Múa')).toBeInTheDocument();
  });

  it('reorders the route: drag handles for editors, and move up or down from the menu', async () => {
    const user = renderItinerary();
    const route = await screen.findByRole('list', { name: 'Các điểm đến theo thứ tự' });
    const names = () =>
      within(route)
        .getAllByRole('listitem')
        .map((item) => item.querySelector('.font-bold')?.textContent);
    const [first, second] = names();
    expect(within(route).getByRole('button', { name: `Kéo để đổi thứ tự ${first}` })).toBeEnabled();

    await user.click(within(route).getByRole('button', { name: `Tuỳ chọn cho ${first}` }));
    // The first stop cannot move further up.
    expect(screen.queryByRole('menuitem', { name: 'Đưa lên trên' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('menuitem', { name: 'Đưa xuống dưới' }));
    expect(
      await screen.findByText(`Đã chuyển ${first} tới vị trí 2/6 trong lộ trình.`),
    ).toBeInTheDocument();
    expect(names().slice(0, 2)).toEqual([second, first]);
  });

  it('plans day by day: adds, completes and deletes an activity', async () => {
    const user = renderItinerary('?view=days');
    const day = await screen.findByRole('listitem', { name: /20 tháng 12/i });
    expect(within(day).getByText('Ăn sáng mì Quảng gần chợ')).toBeInTheDocument();
    // Editors can drag an activity by its handle (to reorder, or onto another day).
    expect(
      within(day).getByRole('button', { name: 'Kéo để sắp xếp Ăn sáng mì Quảng gần chợ' }),
    ).toBeEnabled();

    await user.click(within(day).getByRole('button', { name: 'Thêm hoạt động' }));
    await user.type(within(day).getByRole('textbox', { name: 'Tên hoạt động' }), 'Cà phê muối');
    await user.click(within(day).getByRole('button', { name: 'Thêm' }));
    expect(await within(day).findByText('Cà phê muối')).toBeInTheDocument();

    const done = within(day).getByRole('checkbox', { name: 'Đánh dấu xong: Cà phê muối' });
    await user.click(done);
    expect(
      await within(day).findByRole('checkbox', {
        name: 'Đánh dấu xong: Cà phê muối',
        checked: true,
      }),
    ).toBeInTheDocument();

    await user.click(within(day).getByRole('button', { name: 'Xoá Cà phê muối' }));
    await expect.poll(() => within(day).queryByText('Cà phê muối')).toBeNull();
  });
});
