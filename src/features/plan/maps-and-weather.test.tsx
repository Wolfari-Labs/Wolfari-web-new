import type { ComponentProps } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/app';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RepositoriesProvider } from '@/app/repositories';
import { createMockRepositories } from '@/app/repositories.mock';
import { ApiError } from '@/lib/api/client';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { inForecastWindow } from '@/features/weather/queries';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import type { WeatherRepository } from '@/features/weather/weather-repository';
import { createMockPlanRepository } from './plan-repository.mock';
import type { PlacePage, PlanRepository } from './plan-repository';
import type { TripMap } from './components/trip-map';
import { DetailCard } from './components/place-detail';

type MapProps = ComponentProps<typeof TripMap>;
// jsdom has no WebGL. Drive only the public, settled-map events here. trip-map.test
// exercises the MapLibre adapter itself, including the initial camera fit.
vi.mock('./components/trip-map', async () => {
  const { useEffect, useEffectEvent } = await import('react');
  return {
    TripMap: ({ onViewChange, points, stops }: MapProps) => {
      const initial = useEffectEvent(() => onViewChange?.([107.9, 15.8, 108.5, 16.15], 'initial'));
      useEffect(() => {
        initial();
      }, []);
      return (
        <div
          data-testid="test-map"
          data-ideas={points?.length ?? 0}
          data-stops={stops.length}
          data-pins={stops
            .map((stop) => `${stop.location.name} ${stop.visitNumbers?.join() ?? stop.number}`)
            .join('; ')}
        >
          <button type="button" onClick={() => onViewChange?.([108, 15.85, 108.4, 16.12], 'move')}>
            move map
          </button>
          <button type="button" onClick={() => onViewChange?.([100, 10, 110, 20], 'move')}>
            zoom out
          </button>
          <button
            type="button"
            onClick={() => onViewChange?.([105.8481, 21.0283, 105.8524, 21.0311], 'move')}
          >
            zoom in
          </button>
          <button type="button" onClick={() => onViewChange?.([105.8, 20.9, 105.9, 21.04], 'move')}>
            move north
          </button>
        </div>
      );
    },
  };
});

const trip = MOCK_TRIPS[0]!; // Đà Nẵng – Hội An, 20–23 Dec 2026

function renderAt(
  path: string,
  weather: WeatherRepository = createMockWeatherRepository(),
  plan: PlanRepository = createMockPlanRepository(),
) {
  window.history.pushState({}, '', `/app/trips/${trip.id}/${path}`);
  render(
    <App
      repositories={{
        auth: createMockAuthRepository(),
        trips: createMockTripsRepository(),
        plan,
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
  it('opens four historical stops without a weather burst and pages observations on request', async () => {
    const repositories = createMockRepositories();
    const forecast = vi.spyOn(repositories.weather, 'forecast');
    const client = new QueryClient();
    const user = userEvent.setup();
    const dates = Array.from({ length: 16 }, (_, i) => '2020-01-' + String(i + 1).padStart(2, '0'));
    const app = (id: number) => (
      <QueryClientProvider client={client}>
        <RepositoriesProvider repositories={repositories}>
          <DetailCard
            key={id}
            title={'Điểm ' + id}
            dates={dates}
            point={{ latitude: 12 + id, longitude: 108 }}
            timeZone="Asia/Ho_Chi_Minh"
            onClose={vi.fn()}
          />
        </RepositoriesProvider>
      </QueryClientProvider>
    );
    const view = render(app(0));
    for (let id = 1; id < 4; id++) view.rerender(app(id));
    expect(forecast).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Xem thời tiết đã qua' }));
    await waitFor(() => expect(forecast).toHaveBeenCalledTimes(4));
    await user.click(screen.getByRole('button', { name: 'Ngày sau' }));
    await waitFor(() => expect(forecast).toHaveBeenCalledTimes(8));
    await user.click(screen.getByRole('button', { name: 'Ngày trước' }));
    expect(forecast).toHaveBeenCalledTimes(8);
    expect(forecast.mock.calls.map(([, date]) => date)).toEqual(dates.slice(0, 8));
  });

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
    const user = renderAt('itinerary?day=2026-12-20', { forecast });
    const more = { name: /°.*Xem thêm về thời tiết/ };
    await user.click(await screen.findByRole('button', more, { timeout: 25_000 }));
    const panel = screen.getByRole('group', { name: 'Thời tiết theo giờ' });
    expect(panel).toHaveTextContent(/Chợ Hàn · 20\/12 · \d+–\d+°C/);
    expect(
      within(panel)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      expect.stringMatching(/^09:00.+\d+°.*Khả năng mưa \d+%$/),
      expect.stringMatching(/^12:00/),
      expect.stringMatching(/^15:00/),
      expect.stringMatching(/^18:00/),
    ]);
    expect(panel).toHaveTextContent(/lúc \d\d:00\..*Chỉ số UV \d+\./);
    expect(within(panel).getByRole('link', { name: /Open-Meteo/ })).toHaveAttribute(
      'href',
      'https://open-meteo.com/',
    );
    // Closing from inside the panel hands the keyboard back to the line that opened it.
    await user.click(within(panel).getByRole('button', { name: 'Đóng thời tiết' }));
    expect(panel).not.toBeInTheDocument();
    expect(screen.getByRole('button', more)).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('group', { name: 'Thời tiết theo giờ' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Thời tiết theo giờ' })).not.toBeInTheDocument();
    // Day 4 has no place of its own: it falls back to the trip's first place.
    await user.click(screen.getByRole('button', { name: 'Thứ Tư, 23/12' }));
    await screen.findByRole('heading', { name: 'Thứ Tư, 23/12' });
    await user.click(await screen.findByRole('button', more));
    expect(screen.getByRole('group', { name: 'Thời tiết theo giờ' })).toHaveTextContent(
      'Chợ Hàn · 23/12',
    );
    expect(forecast).toHaveBeenCalledTimes(4);
    // The whole trip shows every day's weather and credits the provider too.
    await user.click(screen.getByRole('button', { name: 'Cả chuyến' }));
    const days = await screen.findAllByRole('button', { name: /^Mở Thứ|^Mở Chủ Nhật/ });
    expect(days).toHaveLength(4);
    for (const day of days) expect(day).toHaveTextContent(/\d+–\d+°/);
    expect(screen.getByRole('link', { name: /Open-Meteo/ })).toBeInTheDocument();
    expect(forecast).toHaveBeenCalledTimes(4);
  }, 40_000);

  it('says in the header which part of the day is rainy, whatever the night brings', async () => {
    twoDaysBeforeTrip();
    // One chance of rain per day for 04:00, 09:00 and 15:00.
    const chances: Record<string, number[]> = {
      '2026-12-20': [0.75, 0.7, 0.1],
      '2026-12-21': [0.75, 0.1, 0.1],
      '2026-12-22': [0.1, 0.7, 0.8],
    };
    const user = renderAt('itinerary?day=2026-12-20', {
      forecast: (_point, date) => {
        const rains = chances[date] ?? [0, 0, 0];
        return Promise.resolve({
          forecast: {
            date,
            maxC: 28,
            minC: 23,
            rain: Math.max(...rains),
            uv: 6,
            hours: rains.map((rain, i) => ({
              hour: [4, 9, 15][i]!,
              temperatureC: 25,
              rain,
              code: null,
              day: i > 0,
            })),
          },
          stale: false,
          credits: [],
        });
      },
    });
    const line = (words: string) =>
      screen.findByRole('button', { name: new RegExp(`23–28°.*${words}`) }, { timeout: 25_000 });
    expect(await line('Mưa buổi sáng')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Thứ Hai, 21\/12/ }));
    await user.click(await line('Trời nắng'));
    // The panel still tells about the rain at night.
    expect(screen.getByRole('group', { name: 'Thời tiết theo giờ' })).toHaveTextContent(
      'Khả năng mưa cao nhất 75% lúc 04:00.',
    );
    await user.click(screen.getByRole('button', { name: /^Thứ Ba, 22\/12/ }));
    expect(await line('Mưa sáng và chiều')).toBeInTheDocument();
  }, 40_000);

  it('falls back to the day’s own numbers when the server knows no hours', async () => {
    twoDaysBeforeTrip();
    const mock = createMockWeatherRepository();
    const user = renderAt('itinerary?day=2026-12-20', {
      async forecast(point, date) {
        const result = await mock.forecast(point, date);
        return {
          ...result,
          forecast: { date, maxC: 28, minC: 23, rain: 0.75, uv: 6 },
        };
      },
    });
    const more = { name: /23–28°.*Xem thêm về thời tiết/ };
    await user.click(await screen.findByRole('button', more, { timeout: 25_000 }));
    const panel = screen.getByRole('group', { name: 'Thời tiết theo giờ' });
    expect(within(panel).queryByRole('list')).not.toBeInTheDocument();
    expect(panel).toHaveTextContent('Khả năng mưa 75%. Chỉ số UV 6.');
  }, 40_000);

  it('makes no forecast calls for a trip beyond the forecast window', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T03:00:00Z'));
    const forecast = vi.fn(createMockWeatherRepository().forecast);
    renderAt('itinerary', { forecast });
    await screen.findByRole('heading', { name: 'Chủ Nhật, 20/12' }, { timeout: 25_000 });
    expect(screen.getByText('Dự báo sẽ có khi còn 16 ngày')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /°/ })).not.toBeInTheDocument();
    expect(forecast).not.toHaveBeenCalled();
  }, 40_000);
});

describe('map in the itinerary', () => {
  it('numbers the pins like the activities beside them', async () => {
    const user = renderAt('itinerary?day=2026-12-21');
    const map = await screen.findByTestId('test-map', {}, { timeout: 25_000 });
    await screen.findByText('Ăn trưa hải sản');
    const rows = () =>
      [...document.querySelectorAll('[data-row] [class*="_place"]')].map((row) => row.textContent);
    expect(rows()).toEqual(['1Biển Mỹ Khê', '2Bà Nà Hills', '3Bà Nà Hills', '4Biển Mỹ Khê']);
    await waitFor(() =>
      expect(map).toHaveAttribute('data-pins', 'Biển Mỹ Khê 1,4; Bà Nà Hills 2,3'),
    );
    // Another day starts at one again, and hiding the map takes the numbers with it.
    await user.click(screen.getByRole('button', { name: 'Thứ Ba, 22/12' }));
    await waitFor(() =>
      expect(map).toHaveAttribute('data-pins', 'Rừng dừa Bảy Mẫu 1; Phố cổ Hội An 2'),
    );
    await user.click(screen.getByRole('button', { name: 'Tuỳ chọn lịch trình' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Ẩn bản đồ' }));
    await waitFor(() => expect(screen.queryByTestId('test-map')).not.toBeInTheDocument());
    expect(rows()).toEqual(['Rừng dừa Bảy Mẫu', 'Phố cổ Hội An']);
  }, 40_000);

  it('narrows the map to one day and back while the list of places is open', async () => {
    const user = renderAt('itinerary?view=route');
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
      await screen.findByRole('heading', { name: 'Khám phá địa điểm' }, { timeout: 25_000 }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/app/trips/${trip.id}/explore`);
    expect(screen.getByRole('link', { name: 'Khám phá' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('link', { name: 'Bản đồ' })).not.toBeInTheDocument();
  }, 40_000);

  it('suggests places around the trip by kind and adds one to the route', async () => {
    twoDaysBeforeTrip();
    const plan = createMockPlanRepository();
    const find = vi.spyOn(plan, 'explorePlaces');
    const user = renderAt('explore', undefined, plan);
    const ideas = await screen.findByRole(
      'region',
      { name: 'Kết quả khám phá' },
      { timeout: 25_000 },
    );
    // Places already in the trip are not suggested again.
    expect(await within(ideas).findByRole('button', { name: /Ngũ Hành Sơn/ })).toBeVisible();
    expect(within(ideas).getByRole('button', { name: /Chùa Cầu/ })).toBeVisible();
    expect(within(ideas).queryByRole('button', { name: /Cầu Rồng/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Ăn uống' }));
    expect(await within(ideas).findByRole('button', { name: /Chợ Cồn/ })).toBeVisible();
    expect(within(ideas).queryByRole('button', { name: /Ngũ Hành Sơn/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tất cả' }));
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
    // Reopening a fresh category and saving a stop do not repeat catalogue calls.
    expect(find).toHaveBeenCalledTimes(2);
  }, 40_000);

  it('waits for explicit confirmation after ten moves, rejects stale adds and never asks for an invalid box', async () => {
    const plan = createMockPlanRepository();
    const search = vi.spyOn(plan, 'explorePlaces');
    const user = renderAt('explore', undefined, plan);
    await screen.findByRole('button', { name: /Ngũ Hành Sơn/ });
    expect(search).toHaveBeenCalledOnce();
    for (let i = 0; i < 10; i++) fireEvent.click(screen.getByText('move map'));
    await user.click(screen.getByRole('button', { name: /Ngũ Hành Sơn/ }));
    expect(screen.queryByRole('button', { name: 'Thêm vào chuyến đi' })).toBeNull();
    await user.click(screen.getByText('zoom out'));
    const submit = screen.getByRole('button', { name: 'Tìm trong vùng này' });
    expect(submit).toBeDisabled();
    expect(screen.getByTestId('test-map')).toHaveAttribute('data-ideas', '0');
    await user.click(screen.getByText('zoom in'));
    expect(submit).toBeEnabled();
    expect(search).toHaveBeenCalledOnce();
    await user.dblClick(submit);
    await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    const bbox = search.mock.calls[1]![1].bbox!;
    expect(bbox[0]).toBeLessThan(bbox[2]);
    expect(bbox[1]).toBeLessThan(bbox[3]);
  }, 25_000);

  it('finds Hanoi from a Da Nang trip, with an explicit viewport option and All even before typing', async () => {
    const plan = createMockPlanRepository();
    const search = vi.spyOn(plan, 'explorePlaces');
    const user = renderAt('explore', undefined, plan);
    await screen.findByRole('button', { name: /Ngũ Hành Sơn/ });
    const all = screen.getByRole('button', { name: 'Tất cả' });
    expect(all).toHaveAttribute('aria-pressed', 'true');
    expect(search.mock.calls[0]![1]).toMatchObject({
      category: 'all',
      bbox: [107.9, 15.8, 108.5, 16.15],
    });
    expect(screen.getByRole('button', { name: /Chợ Cồn/ })).toBeVisible();
    await user.type(screen.getByRole('searchbox'), 'Ho Hoan Kiem{Enter}');
    const result = await screen.findByRole('button', { name: /Hồ Hoàn Kiếm/ });
    expect(search.mock.calls[1]![1]).toMatchObject({
      bbox: null,
      category: 'all',
      q: 'Ho Hoan Kiem',
    });
    expect(search.mock.calls[1]![1]).not.toHaveProperty('near');
    await user.click(screen.getByText('move map'));
    expect(result).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Tìm trong vùng này' }));
    await screen.findByText(/Không có gợi ý nào/);
    expect(search.mock.calls[2]![1].bbox).toEqual([108, 15.85, 108.4, 16.12]);
    await user.click(screen.getByRole('button', { name: 'Tìm toàn quốc' }));
    await user.click(await screen.findByRole('button', { name: /Hồ Hoàn Kiếm/ }));
    expect(screen.getByRole('button', { name: 'Thêm vào chuyến đi' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Xóa từ khóa' }));
    await screen.findByRole('button', { name: /Chợ Cồn/ });
    expect(all).toHaveAttribute('aria-pressed', 'true');
    expect(search.mock.calls.at(-1)![1]).toMatchObject({
      category: 'all',
      bbox: [108, 15.85, 108.4, 16.12],
    });
  }, 25_000);

  it('searches by name on a country-wide map, with no implicit centre for a trip without pins', async () => {
    const plan = createMockPlanRepository();
    const initial = await plan.get(trip.id);
    vi.spyOn(plan, 'get').mockResolvedValue({ ...initial, selected_locations: [] });
    const search = vi.spyOn(plan, 'explorePlaces');
    const user = renderAt('explore', undefined, plan);
    await user.click(await screen.findByText('zoom out'));
    expect(screen.getByRole('button', { name: 'Tìm trong vùng này' })).toBeDisabled();
    await user.type(screen.getByRole('searchbox'), 'Ho Hoan Kiem{Enter}');
    await screen.findByRole('button', { name: /Hồ Hoàn Kiếm/ });
    expect(search.mock.calls[0]![1]).toEqual({ bbox: null, q: 'Ho Hoan Kiem', category: 'all' });
    await user.click(screen.getByRole('button', { name: 'Tìm trong vùng này' }));
    await waitFor(() =>
      expect(search.mock.calls[1]![1]).toMatchObject({
        bbox: [100, 10, 110, 20],
        q: 'Ho Hoan Kiem',
        category: 'all',
      }),
    );
  }, 25_000);

  it('retains the card after leaving the frame and verifies the exact place before the separate add action', async () => {
    const plan = createMockPlanRepository();
    const sample = (await plan.searchPlaces(trip.id, { q: 'Ngũ Hành Sơn' }))[0]!;
    const check = vi
      .spyOn(plan, 'getPlace')
      .mockResolvedValueOnce({ ...sample, id: 'different-id' })
      .mockResolvedValueOnce({ ...sample, selection_token: 'newly-issued' });
    const save = vi.spyOn(plan, 'selectPlace').mockResolvedValue(undefined);
    const user = renderAt('explore', undefined, plan);
    await user.click(await screen.findByRole('button', { name: /Ngũ Hành Sơn/ }));
    const detail = screen.getByRole('region', { name: 'Chi tiết Ngũ Hành Sơn' });
    await user.click(screen.getByText('move north'));
    expect(detail).toBeVisible();
    const refresh = within(detail).getByRole('button', { name: 'Kiểm tra lại để thêm' });
    await user.click(refresh);
    expect(check).toHaveBeenCalledWith(trip.id, sample.id);
    expect(within(detail).queryByRole('button', { name: 'Thêm vào chuyến đi' })).toBeNull();
    await user.click(refresh);
    const confirm = await within(detail).findByRole('button', { name: 'Thêm vào chuyến đi' });
    expect(save).not.toHaveBeenCalled();
    await user.click(confirm);
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(save.mock.calls[0]![2]).toBe('newly-issued');
  }, 25_000);

  it('can page past ten previously saved results and restarts a changed catalogue without reusing a stale first page', async () => {
    const plan = createMockPlanRepository();
    const initial = await plan.get(trip.id);
    const sample = (await plan.searchPlaces(trip.id, { q: 'Ngũ Hành Sơn' }))[0]!;
    const saved = Array.from({ length: 10 }, (_, i) => ({ ...sample, id: 'saved-' + i }));
    vi.spyOn(plan, 'get').mockResolvedValue({
      ...initial,
      selected_locations: saved.map((item, i) => ({
        ...initial.selected_locations[0]!,
        id: 'stop-' + i,
        provider_place_id: item.id,
      })),
    });
    const meta = { status: 'SUCCESS' as const, stale: false, warnings: [], bbox_truncated: false };
    const search = vi
      .spyOn(plan, 'explorePlaces')
      .mockResolvedValueOnce({ items: saved, meta: { ...meta, nextCursor: 'next' } })
      .mockResolvedValueOnce({ items: [sample], meta: { ...meta, nextCursor: 'old' } })
      .mockRejectedValueOnce(
        new ApiError({
          status: 400,
          code: 'VALIDATION_FAILED',
          details: { reason: 'PLACES_CURSOR_STALE' },
        }),
      )
      .mockResolvedValueOnce({ items: [{ ...sample, id: 'new', name: 'Mục mới' }], meta });
    const user = renderAt('explore', undefined, plan);
    await user.click(await screen.findByRole('button', { name: 'Xem thêm' }));
    expect(await screen.findByRole('button', { name: /Ngũ Hành Sơn/ })).toBeVisible();
    expect(search.mock.calls[0]![1].exclude).toEqual(saved.map((item) => item.id));
    expect(search.mock.calls[1]![1].cursor).toBe('next');
    await user.click(screen.getByRole('button', { name: 'Xem thêm' }));
    expect(await screen.findByRole('button', { name: /Mục mới/ })).toBeVisible();
    expect(search.mock.calls.map(([, params]) => params.cursor)).toEqual([
      undefined,
      'next',
      'old',
      undefined,
    ]);
  }, 25_000);

  it('coalesces category taps, submits the keyword and category together and never shows late data', async () => {
    const plan = createMockPlanRepository();
    const search = vi.spyOn(plan, 'explorePlaces');
    const user = renderAt('explore', undefined, plan);
    await screen.findByRole('button', { name: /Ngũ Hành Sơn/ });
    await user.click(screen.getByRole('button', { name: 'Cà phê' }));
    await user.click(screen.getByRole('button', { name: 'Ăn uống' }));
    await screen.findByRole('button', { name: /Chợ Cồn/ });
    expect(search).toHaveBeenCalledTimes(2);
    const input = screen.getByRole('searchbox', { name: /Tên địa điểm/ });
    await user.type(input, 'Chùa');
    await user.click(screen.getByRole('button', { name: 'Tham quan' }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
    });
    expect(search).toHaveBeenCalledTimes(2);
    let release!: (page: PlacePage) => void;
    const late = new Promise<PlacePage>((resolve) => {
      release = resolve;
    });
    search.mockImplementationOnce(() => late);
    await user.click(input);
    await user.keyboard('{Enter}');
    expect(search).toHaveBeenLastCalledWith(
      trip.id,
      expect.objectContaining({ category: 'tourism', q: 'Chùa' }),
      expect.anything(),
    );
    const signal = search.mock.calls.at(-1)![2];
    await user.clear(input);
    await user.type(input, 'ngu hanh{Enter}');
    await screen.findByRole('button', { name: /Ngũ Hành Sơn/ });
    expect(signal?.aborted).toBe(true);
    await act(async () => {
      release({
        items: [],
        meta: { status: 'ERROR', stale: false, warnings: [], bbox_truncated: false },
      });
    });
    expect(screen.getByRole('button', { name: /Ngũ Hành Sơn/ })).toBeInTheDocument();
  }, 25_000);

  it('abandons a pending viewport immediately on pan without automatically fetching another', async () => {
    const plan = createMockPlanRepository();
    const search = vi
      .spyOn(plan, 'explorePlaces')
      .mockImplementationOnce(() => new Promise(() => {}));
    const user = renderAt('explore', undefined, plan);
    await waitFor(() => expect(search).toHaveBeenCalledOnce());
    const signal = search.mock.calls[0]![2];
    await user.click(screen.getByText('move map'));
    expect(signal?.aborted).toBe(true);
    expect(search).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Tìm trong vùng này' }));
    await screen.findByRole('button', { name: /Ngũ Hành Sơn/ });
    expect(search).toHaveBeenCalledTimes(2);
  }, 25_000);

  it('keeps photo failures non-blocking and distinguishes a catalogue failure from no matches', async () => {
    const plan = createMockPlanRepository();
    const sample = (await plan.searchPlaces(trip.id, { q: 'Ngũ Hành Sơn' }))[0]!;
    const meta = { stale: false, bbox_truncated: false };
    vi.spyOn(plan, 'explorePlaces')
      .mockResolvedValueOnce({
        items: [sample],
        meta: { ...meta, status: 'SUCCESS', warnings: ['POI_IMAGES_UNAVAILABLE'] },
      })
      .mockResolvedValueOnce({
        items: [],
        meta: { ...meta, status: 'ERROR', warnings: ['POI_CATALOG_UNAVAILABLE'] },
      })
      .mockResolvedValueOnce({
        items: [],
        meta: { ...meta, status: 'NO_RESULT', warnings: [] },
      });
    const user = renderAt('explore', undefined, plan);
    await screen.findByText(/Ảnh chưa tải được/);
    await user.click(screen.getByRole('button', { name: /Ngũ Hành Sơn/ }));
    expect(screen.getByRole('button', { name: 'Thêm vào chuyến đi' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Ăn uống' }));
    await screen.findByText(/Chưa tải được danh mục địa điểm/);
    expect(screen.queryByText(/Không có gợi ý nào/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByText(/Không có gợi ý nào/);
  }, 25_000);

  it('does not silently broaden a keyword request on an older gateway', async () => {
    const plan = createMockPlanRepository();
    const search = vi.spyOn(plan, 'explorePlaces');
    const user = renderAt('explore', undefined, plan);
    await screen.findByRole('button', { name: /Ngũ Hành Sơn/ });
    search.mockRejectedValueOnce(new ApiError({ status: 503, code: 'PLACES_SCOPE_UNSUPPORTED' }));
    const input = screen.getByRole('searchbox', { name: /Tên địa điểm/ });
    await user.type(input, 'chua{Enter}');
    await screen.findByText(/Máy chủ chưa hỗ trợ phạm vi tìm kiếm này/);
    expect(screen.queryByRole('button', { name: /Ngũ Hành Sơn/ })).toBeNull();
    expect(search).toHaveBeenCalledTimes(2);
    await user.clear(input);
    await user.keyboard('{Enter}');
    await screen.findByRole('button', { name: /Ngũ Hành Sơn/ });
    expect(search).toHaveBeenCalledTimes(2);
  }, 25_000);

  it('bounds overlong results before filtering, renders truncation, and keeps all saved markers', async () => {
    const plan = createMockPlanRepository();
    const initial = await plan.get(trip.id);
    const sample = (await plan.searchPlaces(trip.id, { q: 'Ngũ Hành Sơn' }))[0]!;
    const fifteen = Array.from({ length: 15 }, (_, i) => ({
      ...initial.selected_locations[0]!,
      id: 'stop-' + i,
    }));
    vi.spyOn(plan, 'get').mockResolvedValue({ ...initial, selected_locations: fifteen });
    vi.spyOn(plan, 'explorePlaces').mockResolvedValue({
      items: Array.from({ length: 150 }, (_, i) => ({
        ...sample,
        id: 'idea-' + i,
        name: 'Nhà hàng ' + i,
      })),
      meta: { status: 'SUCCESS', stale: false, warnings: [], bbox_truncated: true },
    });
    renderAt('explore', undefined, plan);
    await screen.findByText(/Đang hiển thị một phần/);
    expect(screen.getAllByRole('button', { name: /Nhà hàng/ })).toHaveLength(10);
    expect(screen.getByTestId('test-map')).toHaveAttribute('data-ideas', '10');
    expect(screen.getByTestId('test-map')).toHaveAttribute('data-stops', '15');
  }, 25_000);

  it('does not pick a default city for empty trips or mistake provider errors for zero matches', async () => {
    const plan = createMockPlanRepository();
    const initial = await plan.get(trip.id);
    vi.spyOn(plan, 'get').mockResolvedValue({ ...initial, selected_locations: [] });
    const search = vi.spyOn(plan, 'explorePlaces').mockResolvedValueOnce({
      items: [],
      meta: {
        status: 'ERROR',
        stale: false,
        warnings: ['PROVIDER_NOT_CONFIGURED'],
        bbox_truncated: false,
      },
    });
    const user = renderAt('explore', undefined, plan);
    await screen.findByTestId('test-map');
    expect(search).not.toHaveBeenCalled();
    await user.click(screen.getByText('move north'));
    await user.click(screen.getByRole('button', { name: 'Tìm trong vùng này' }));
    expect(await screen.findByText(/Chưa truy cập được nguồn/)).toBeVisible();
    expect(screen.queryByText(/Không có gợi ý nào/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByRole('button', { name: /Hồ Hoàn Kiếm/ });
    expect(search).toHaveBeenCalledTimes(2);
  }, 25_000);
});
