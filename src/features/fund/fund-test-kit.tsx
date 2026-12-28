import { act, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '@/app/app';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockAuthRepository, MOCK_USER } from '@/features/auth/auth-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import type { MockFundWorld } from './advanced-repository.mock';
import type { HandoverAction } from './advanced-repository';
import type { FundRepository } from './fund-repository';
import { createMockFundRepository } from './fund-repository.mock';

const crew = (trip: number, member: number) =>
  `40000000-0000-4000-8000-${String(trip * 100 + member).padStart(12, '0')}`;
export const ME = MOCK_USER.id;
/** Trip 1 (index 0): you own it and hold the money. */
export const HA = crew(1, 0);
export const BAO_AN = crew(1, 2);
/** Trip 4 (index 3): you own it, Khánh Linh holds the money. */
export const LINH = crew(4, 0);
export const GIA_BAO = crew(4, 1);

export const tripAt = (index: number) => {
  const trip = MOCK_TRIPS[index];
  if (!trip) throw new Error('missing mock trip');
  return trip;
};

/** Opens the Fund page of a trip, signed in as `userId`. */
export function openFund(
  index: number,
  { search = '', userId = ME, fund }: { search?: string; userId?: string; fund: FundRepository },
) {
  window.history.pushState({}, '', `/app/trips/${tripAt(index).id}/budget${search}`);
  const auth = createMockAuthRepository();
  if (userId !== ME) auth.restore = async () => ({ ...MOCK_USER, id: userId });
  const page = render(
    <App
      repositories={{
        auth,
        trips: createMockTripsRepository(),
        plan: createMockPlanRepository(),
        fund,
        crew: createMockCrewRepository(),
        account: createMockAccountRepository(),
        weather: createMockWeatherRepository(),
      }}
    />,
  );
  return { user: userEvent.setup(), ...page };
}

/** The reader comes back to the tab, which reads the Fund again at once. */
export const comeBack = () =>
  act(async () => {
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  });

export async function fundOf(repo: FundRepository, index: number) {
  const fund = await repo.get(tripAt(index).id);
  if (!fund) throw new Error('missing mock fund');
  return fund;
}

/** One step of the running hand-over, taken by somebody through their own repository. */
export async function step(
  repo: FundRepository,
  index: number,
  action: HandoverAction,
  reason?: string,
) {
  const fund = await fundOf(repo, index);
  const row = (await repo.handovers(fund.id)).find(
    (item) => item.status === 'NOMINATED' || item.status === 'ACCEPTED',
  );
  if (!row) throw new Error('no hand-over is running');
  await repo.handoverAction(fund, row, action, reason);
}

/** Takes the Fund from one Holder to the next, with a confirmed default account at the end. */
export async function handOver(world: MockFundWorld, index: number, from: string, to: string) {
  const [owner, old, next] = [ME, from, to].map((user) => createMockFundRepository(user, world));
  if (!owner || !old || !next) throw new Error('missing repository');
  const fund = await fundOf(owner, index);
  const running = (await owner.handovers(fund.id)).find((item) => item.status === 'NOMINATED');
  if (running && running.new_holder_user_id !== to) await step(owner, index, 'cancel', 'Đổi người');
  if (running?.new_holder_user_id !== to)
    await owner.createHandover(await fundOf(owner, index), to);
  await step(next, index, 'accept');
  await step(old, index, 'confirm');
  await step(next, index, 'confirm');
  await owner.createDestination(await fundOf(owner, index), {
    bankCode: 'MB',
    accountNumber: '0988123456',
    accountName: 'THU QUY MOI',
    isDefault: true,
  });
  const after = await fundOf(next, index);
  const account = (await next.destinations(after.id)).find((item) => item.active);
  if (!account) throw new Error('missing account');
  await next.confirmDestination(after, account);
}

export async function contributionsOf(repo: FundRepository, index: number) {
  const fund = await fundOf(repo, index);
  return (await repo.requests(fund.id)).flatMap((request) => request.contributions);
}
