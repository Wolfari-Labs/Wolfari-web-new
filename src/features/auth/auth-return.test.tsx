import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository, MOCK_LOGIN, MOCK_VERIFY } from './auth-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';

const trip = `/app/trips/${MOCK_TRIPS[0]!.id}/overview`;

function open(path: string, auth: ReturnType<typeof createMockAuthRepository>) {
  window.history.pushState({}, '', path);
  render(
    <App
      repositories={{
        auth,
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

const here = () => window.location.pathname + window.location.search;

async function signUp(next: string) {
  const user = open(
    `/?auth=register&next=${encodeURIComponent(next)}`,
    createMockAuthRepository({ signedIn: false, emailVerified: false }),
  );
  const dialog = await screen.findByRole('dialog', {}, { timeout: 25_000 });
  await user.type(within(dialog).getByLabelText('Họ và tên'), 'Minh Anh');
  await user.type(within(dialog).getByLabelText('Email'), MOCK_LOGIN.email);
  await user.type(within(dialog).getByLabelText('Mật khẩu'), MOCK_LOGIN.password);
  await user.click(within(dialog).getByRole('button', { name: 'Tạo tài khoản' }));
  await user.type(await screen.findByLabelText('Mã 6 số'), MOCK_VERIFY.code);
  // The button also goes away on its own if the last digit submits the form.
  const submit = screen.queryByRole('button', { name: /^Xác minh/ });
  if (submit) await user.click(submit);
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/app/), { timeout: 8000 });
}

it('opens the trips page for a new account, not the trip someone else had open', async () => {
  await signUp(trip);
  expect(here()).toBe('/app');
}, 40_000);

it('still continues with the trip a visitor named before signing up', async () => {
  await signUp('/app?draft=Hue');
  // The form takes the draft out of the address once it has opened with it.
  expect(await screen.findByDisplayValue('Hue', {}, { timeout: 8000 })).toBeInTheDocument();
}, 40_000);

it('leaves no way back to the trip after signing out on it', async () => {
  const user = open(trip, createMockAuthRepository());
  const [menu] = await screen.findAllByRole('button', { name: /tài khoản/i }, { timeout: 25_000 });
  await user.click(menu!);
  await user.click(await screen.findByRole('menuitem', { name: 'Đăng xuất' }));
  await waitFor(() => expect(window.location.pathname).toBe('/'), { timeout: 8000 });
  // Two navigations compete here: let both finish.
  await act(() => new Promise((resolve) => setTimeout(resolve, 1000)));
  expect(here()).not.toContain('trips');
}, 40_000);
