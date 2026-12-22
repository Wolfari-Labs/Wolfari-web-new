import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { preparationItems } from './preparation-model';
import { createMockTripsRepository, MOCK_TRIPS } from './trips-repository.mock';

const [upcoming, , completed] = MOCK_TRIPS; // Đà Nẵng – Hội An, 20–23 Dec 2026

describe('preparation model', () => {
  it('reads what is left from the plan and when the forecast reaches the trip', async () => {
    const plan = await createMockPlanRepository().get(upcoming!.id);
    const steps = (now: string) =>
      Object.fromEntries(
        preparationItems(upcoming!, plan, new Date(now)).map((item) => [item.step, item]),
      );
    const early = steps('2026-11-25T03:00:00Z'); // 25 days before
    expect(early.weather).toMatchObject({ done: false, values: { days: 10 } });
    expect(early.itinerary?.values.total).toBe(4);
    expect(early.packing?.to).toBe('packing');
    // From 15 days before, the 16-day forecast covers the first day.
    expect(steps('2026-12-05T03:00:00Z').weather?.done).toBe(true);
  });
});

describe('preparation panel', () => {
  beforeEach(() => {
    // Two days before the fixed December trip, after the completed October trip.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-18T03:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function renderOverview(tripId: string) {
    window.history.pushState({}, '', `/app/trips/${tripId}/overview`);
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

  it('lists what to finish before the trip and opens the packing ideas', async () => {
    const user = renderOverview(upcoming!.id);
    const panel = within(
      await screen.findByRole('region', { name: 'Chuẩn bị trước chuyến' }, { timeout: 15_000 }),
    );
    expect(panel.getByText(/^\d\/4 đã sẵn sàng$/)).toBeVisible();
    expect(panel.getByRole('link', { name: /Lịch trình.*ngày đã có hoạt động/ })).toHaveAttribute(
      'href',
      `/app/trips/${upcoming!.id}/itinerary`,
    );
    expect(panel.getByRole('link', { name: /Trang phục/ })).toHaveAttribute(
      'href',
      `/app/trips/${upcoming!.id}/dress-code`,
    );
    await user.click(panel.getByRole('button', { name: 'Gợi ý hành lý' }));
    expect(await screen.findByRole('dialog', { name: 'Gợi ý hành lý' })).toBeVisible();
  });

  it('is gone once the trip is over', async () => {
    renderOverview(completed!.id);
    expect(await screen.findByRole('region', { name: 'Hành trình đã đi' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Chuẩn bị trước chuyến' })).not.toBeInTheDocument();
  });
});
