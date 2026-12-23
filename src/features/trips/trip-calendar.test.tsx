import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { holidayBlocks, monthGrid, toDay } from './trip-calendar-model';
import { createMockTripsRepository, MOCK_TRIPS, mockTrip } from './trips-repository.mock';
import { MemoryRouter } from 'react-router';
import { TripCalendar } from './components/trip-calendar';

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

describe('trip calendar model', () => {
  it('lays out months from Monday', () => {
    // 1 July 2027 is a Thursday.
    expect(monthGrid(2027, 6)[0]).toEqual([
      null,
      null,
      null,
      '2027-07-01',
      '2027-07-02',
      '2027-07-03',
      '2027-07-04',
    ]);
  });

  it('joins back-to-back holidays and stretches them over the weekend', () => {
    const blocks = holidayBlocks(2027);
    expect(blocks.find((block) => block.ids.includes('tet'))).toMatchObject({
      first: '2027-02-05',
      last: '2027-02-09',
    });
    // 30/4 is a Friday: 30/4 + 1/5 + Sunday make three days off.
    expect(blocks.find((block) => block.ids.includes('labour'))).toMatchObject({
      ids: ['reunification', 'labour'],
      from: '2027-04-30',
      to: '2027-05-02',
    });
  });
});

describe('trip calendar view', () => {
  it('keeps the first date while going from December to January', async () => {
    const user = renderAt('/app/calendar');
    await screen.findByRole('heading', { name: 'Chuyến đi trong năm' });
    const year = Number(toDay(new Date()).slice(0, 4)) + 2;
    for (let i = 0; i < 2; i++) await user.click(screen.getByRole('button', { name: 'Năm sau' }));
    const december = screen.getByRole('region', { name: `Tháng 12 ${year}` });
    await user.click(within(december).getByText('31', { selector: 'button' }));
    await user.click(screen.getByRole('button', { name: 'Năm sau' }));
    const january = screen.getByRole('region', { name: `Tháng 1 ${year + 1}` });
    await user.click(within(january).getByText('2', { selector: 'button' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Ngày đi')).toHaveTextContent(`31 thg 12, ${year}`);
    expect(within(dialog).getByLabelText('Ngày về')).toHaveTextContent(`2 thg 1, ${year + 1}`);
  });

  it('lists every overlapping trip and offers a new range with a warning', async () => {
    const year = toDay(new Date()).slice(0, 4);
    const user = userEvent.setup();
    const trips = ['Hà Nội', 'Ninh Bình'].map((name, i) =>
      mockTrip(i + 1, name, `${year}-04-10`, `${year}-04-13`, 'UPCOMING', null, null),
    );
    render(
      <MemoryRouter>
        <TripCalendar trips={trips} />
      </MemoryRouter>,
    );
    const april = screen.getByRole('region', { name: `Tháng 4 ${year}` });
    await user.click(within(april).getByText('11', { selector: 'button' }));
    const picker = within(await screen.findByRole('dialog', { name: 'Chọn chuyến đi' }));
    for (const trip of trips)
      expect(picker.getByRole('link', { name: new RegExp(trip.name) })).toHaveAttribute(
        'href',
        `/app/trips/${trip.id}`,
      );
    await user.click(picker.getByRole('button', { name: /Bắt đầu chuyến khác/ }));
    await user.click(within(april).getByText('16', { selector: 'button' }));
    expect(await screen.findByRole('button', { name: 'Vẫn tạo chuyến mới' })).toBeVisible();
  });
  it('shows this year’s trips and creates a trip from two clicked days', async () => {
    const user = renderAt('/app/calendar');
    expect(await screen.findByRole('link', { name: 'Lịch', current: 'page' })).toBeInTheDocument();
    const ongoing = MOCK_TRIPS.find((trip) => trip.lifecycle === 'ONGOING');
    const tripsCard = await screen.findByRole('heading', { name: 'Chuyến đi trong năm' });
    expect(
      within(tripsCard.parentElement as HTMLElement).getByRole('link', {
        name: new RegExp(ongoing?.name ?? ''),
      }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Năm sau' }));
    const next = Number(toDay(new Date()).slice(0, 4)) + 1;
    const july = screen.getByRole('region', { name: `Tháng 7 ${next}` });
    await user.click(within(july).getByText('12', { selector: 'button' }));
    expect(screen.getByText(/chọn ngày kết thúc/)).toBeInTheDocument();
    await user.click(within(july).getByText('16', { selector: 'button' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Ngày đi')).toHaveTextContent(`12 thg 7, ${next}`);
    expect(within(dialog).getByLabelText('Ngày về')).toHaveTextContent(`16 thg 7, ${next}`);
    await user.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(window.location.pathname).toBe('/app/calendar');
  });
});
