import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type * as ConfigModule from '@/lib/config';
import { App } from '@/app/app';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { createMockTripsRepository } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { formatSeason, IDEAS, inSeason, seasonRanges, sortForMonth } from './ideas';

// Discover only exists behind its flag; this build is the real-API one with the flag on.
vi.mock('@/lib/config', async (importOriginal) => {
  const actual = await importOriginal<typeof ConfigModule>();
  return {
    ...actual,
    config: { ...actual.config, features: { ...actual.config.features, discover: true } },
  };
});

describe('trip ideas', () => {
  it('reads the best months as runs, across the new year too', () => {
    expect(seasonRanges([11, 12, 1, 2, 3])).toEqual([[11, 3]]);
    expect(seasonRanges([3, 4, 5, 9, 10, 11])).toEqual([
      [3, 5],
      [9, 11],
    ]);
    expect(seasonRanges([7])).toEqual([[7, 7]]);
    expect(seasonRanges([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toEqual([[1, 12]]);
    expect(formatSeason([11, 12, 1, 2, 3], 'vi')).toBe('11–3');
    expect(formatSeason([3, 4, 5, 9, 10, 11], 'en')).toBe('Mar–May, Sep–Nov');
  });

  it('lists the ideas in season first', () => {
    const december = sortForMonth(IDEAS, 12);
    const firstOut = december.findIndex((idea) => !inSeason(idea, 12));
    expect(firstOut).toBeGreaterThan(0);
    expect(december.slice(firstOut).every((idea) => !inSeason(idea, 12))).toBe(true);
    expect(december.map((idea) => idea.id).sort()).toEqual(IDEAS.map((idea) => idea.id).sort());
  });
});

describe('discover page', () => {
  it('filters by kind of trip and starts a trip from an idea', async () => {
    window.history.pushState({}, '', '/app/discover');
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
    const user = userEvent.setup();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Khám phá' }, { timeout: 15_000 }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Khám phá' })).toHaveAttribute('href', '/app/discover');
    const list = () => within(screen.getByRole('list', { name: 'Ý tưởng chuyến đi' }));
    expect(list().getAllByRole('heading', { level: 2 })).toHaveLength(IDEAS.length);

    await user.click(screen.getByRole('radio', { name: 'Núi & đèo' }));
    expect(
      list()
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent)
        .sort(),
    ).toEqual(['Cao Bằng', 'Hà Giang', 'Đà Lạt'].sort());

    await user.click(list().getByRole('button', { name: 'Lên chuyến tới Hà Giang' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Chuyến đi mới' }));
    expect(dialog.getByRole('textbox', { name: /Tên chuyến đi/ })).toHaveValue('Hà Giang 4 ngày');
    expect(dialog.getByText('Hà Giang', { selector: 'span' })).toBeVisible();
  });
});
