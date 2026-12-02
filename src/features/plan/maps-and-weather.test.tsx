import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { inForecastWindow } from '@/features/weather/queries';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import type { WeatherRepository } from '@/features/weather/weather-repository';
import { createMockPlanRepository } from './plan-repository.mock';

const trip = MOCK_TRIPS[0]!; // Đà Nẵng – Hội An, 20–23 Dec 2026

function renderAt(path: string, weather: WeatherRepository = createMockWeatherRepository()) {
  window.history.pushState({}, '', `/app/trips/${trip.id}/${path}`);
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips: createMockTripsRepository(),
        plan: createMockPlanRepository(),
        fund: createMockFundRepository(),
        crew: createMockCrewRepository(),
        account: createMockAccountRepository(),
        weather,
      }}
    />,
  );
  return userEvent.setup();
}

/** Pretend today is two days before the trip, so all of it is inside the forecast window. */
function twoDaysBeforeTrip() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-18T03:00:00Z'));
}

afterEach(() => {
  vi.useRealTimers();
});

describe('weather', () => {
  it('only asks for days the provider can forecast: today and the next 15 days', () => {
    const now = Date.parse('2026-12-02T05:00:00Z');
    const zone = 'Asia/Ho_Chi_Minh';
    expect(inForecastWindow('2026-12-01', zone, now)).toBe(false);
    expect(inForecastWindow('2026-12-02', zone, now)).toBe(true);
    expect(inForecastWindow('2026-12-17', zone, now)).toBe(true);
    expect(inForecastWindow('2026-12-18', zone, now)).toBe(false);
  });

  it('shows each day’s forecast at that day’s place, with the provider credit', async () => {
    twoDaysBeforeTrip();
    const forecast = vi.fn(createMockWeatherRepository().forecast);
    renderAt('itinerary?view=days', { forecast });
    const day1 = await screen.findByRole('listitem', { name: /20 tháng 12/ }, { timeout: 25_000 });
    expect(await within(day1).findByRole('img', { name: /^Chợ Hàn · \d+–\d+°C/ })).toBeVisible();
    // Day 4 has no place of its own: it falls back to the trip's first place.
    const day4 = screen.getByRole('listitem', { name: /23 tháng 12/ });
    expect(await within(day4).findByRole('img', { name: /^Chợ Hàn · / })).toBeVisible();
    expect(screen.getByRole('link', { name: /Open-Meteo/ })).toHaveAttribute(
      'href',
      'https://open-meteo.com/',
    );
    expect(forecast).toHaveBeenCalledTimes(4);
  }, 40_000);

  it('makes no forecast calls for a trip beyond the forecast window', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T03:00:00Z'));
    const forecast = vi.fn(createMockWeatherRepository().forecast);
    renderAt('itinerary?view=days', { forecast });
    await screen.findByRole('listitem', { name: /20 tháng 12/ }, { timeout: 25_000 });
    expect(screen.queryByRole('img', { name: /°C/ })).not.toBeInTheDocument();
    expect(forecast).not.toHaveBeenCalled();
  }, 40_000);
});

describe('map in the itinerary', () => {
  it('narrows the map to one day and back', async () => {
    const user = renderAt('itinerary');
    const days = await screen.findByRole(
      'group',
      { name: 'Xem bản đồ theo ngày' },
      { timeout: 25_000 },
    );
    const all = within(days).getByRole('button', { name: 'Mọi ngày' });
    expect(all).toHaveAttribute('aria-pressed', 'true');
    // One button per trip day (20–23 Dec) after "every day".
    expect(within(days).getAllByRole('button')).toHaveLength(5);
    await user.click(within(days).getByRole('button', { name: 'Ngày 2' }));
    expect(within(days).getByRole('button', { name: 'Ngày 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(all).toHaveAttribute('aria-pressed', 'false');
  }, 40_000);
});

describe('explore tab', () => {
  it('replaces the old map tab, which now redirects to it', async () => {
    renderAt('map');
    expect(
      await screen.findByRole('heading', { name: 'Khám phá quanh chuyến đi' }, { timeout: 25_000 }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/app/trips/${trip.id}/explore`);
    expect(screen.getByRole('link', { name: 'Khám phá' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('link', { name: 'Bản đồ' })).not.toBeInTheDocument();
  }, 40_000);

  it('suggests places around the trip by kind and adds one to the route', async () => {
    twoDaysBeforeTrip();
    const user = renderAt('explore');
    const ideas = await screen.findByRole(
      'region',
      { name: 'Gợi ý trong khung bản đồ' },
      { timeout: 25_000 },
    );
    // Places already in the trip are not suggested again.
    expect(await within(ideas).findByRole('button', { name: /Ngũ Hành Sơn/ })).toBeVisible();
    expect(within(ideas).getByRole('button', { name: /Chùa Cầu/ })).toBeVisible();
    expect(within(ideas).queryByRole('button', { name: /Cầu Rồng/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ăn uống' }));
    expect(await within(ideas).findByRole('button', { name: /Chợ Cồn/ })).toBeVisible();
    expect(within(ideas).queryByRole('button', { name: /Ngũ Hành Sơn/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tham quan' }));
    await user.click(await within(ideas).findByRole('button', { name: /Ngũ Hành Sơn/ }));
    const card = screen.getByRole('region', { name: 'Chi tiết Ngũ Hành Sơn' });
    expect(within(card).getByText('Nên dành khoảng 2 giờ 00')).toBeInTheDocument();
    const forecast = within(card).getByRole('list', { name: 'Dự báo thời tiết' });
    expect(await within(forecast).findAllByRole('listitem', { name: /°C/ })).toHaveLength(4);

    await user.click(within(card).getByRole('button', { name: 'Thêm vào chuyến đi' }));
    expect(await within(card).findByText('Đã có trong chuyến đi')).toBeInTheDocument();
    // Once added it is part of the trip, so it leaves the suggestions.
    expect(within(ideas).queryByRole('button', { name: /Ngũ Hành Sơn/ })).not.toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Đóng chi tiết' }));
    expect(screen.queryByRole('region', { name: /^Chi tiết/ })).not.toBeInTheDocument();
  }, 40_000);
});
