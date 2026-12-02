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
import { createMockTripsRepository, MOCK_TRIPS } from './trips-repository.mock';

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
