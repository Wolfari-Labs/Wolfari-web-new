import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type * as ConfigModule from '@/lib/config';
import { App } from '@/app/app';
import { createMockAccountRepository } from '@/features/account/account-repository.mock';
import { createMockAuthRepository } from '@/features/auth/auth-repository.mock';
import { createMockCrewRepository } from '@/features/crew/crew-repository.mock';
import { createMockFundRepository } from '@/features/fund/fund-repository.mock';
import { createMockTripsRepository, MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import { createMockWeatherRepository } from '@/features/weather/weather-repository.mock';
import { draftActivity, draftPlan, PACE_SLOTS } from './auto-plan-model';
import { activityDate, buildStops, tripDates } from './itinerary-model';
import { createMockPlanRepository } from './plan-repository.mock';

vi.mock('@/lib/config', async (importOriginal) => {
  const actual = await importOriginal<typeof ConfigModule>();
  return {
    ...actual,
    config: { ...actual.config, features: { ...actual.config.features, aiPlanner: true } },
  };
});

const trip = MOCK_TRIPS[0]!; // Đà Nẵng – Hội An, 20–23 Dec 2026
const zone = trip.timezone;

/** The mock plan visits every picked place; pin two more that nothing visits yet. */
async function planWithNewPlaces() {
  const repository = createMockPlanRepository();
  for (const [name, latitude, longitude] of [
    ['Ngũ Hành Sơn', '16.0042', '108.2635'],
    ['Bán đảo Sơn Trà', '16.1186', '108.2775'],
  ] as const) {
    const { plan_version } = await repository.get(trip.id);
    await repository.createPin(trip.id, plan_version, { name, address: null, latitude, longitude });
  }
  return repository;
}

describe('auto plan draft', () => {
  it('only places what no activity visits, emptiest day first, within the pace', async () => {
    const plan = await (await planWithNewPlaces()).get(trip.id);
    const dates = tripDates(trip);
    const visited = new Set(plan.activities.map((activity) => activity.selected_location_id));
    const draft = draftPlan(plan, dates, zone, 'packed');
    expect(draft.map((stop) => stop.name).sort()).toEqual(['Bán đảo Sơn Trà', 'Ngũ Hành Sơn']);
    for (const stop of draft) {
      expect(visited.has(stop.locationId)).toBe(false);
      expect(dates).toContain(stop.date);
      expect(PACE_SLOTS.packed).toContain(stop.time);
    }
    // No drafted stop starts before the stop above it on the route ends.
    const stops = buildStops(plan, zone);
    const placed = new Map(draft.map((stop) => [stop.locationId, stop.date]));
    for (const stop of draft) {
      const above = stops[stops.findIndex((item) => item.location.id === stop.locationId) - 1];
      const end = above && (placed.get(above.location.id) ?? above.dates.at(-1));
      if (end) expect(stop.date >= end).toBe(true);
    }
    // Among the days that keep that order, the emptiest one wins.
    const load = (date: string) =>
      plan.activities.filter((activity) => activityDate(activity, zone) === date).length;
    const first = draft.find((stop) => stop.name === 'Ngũ Hành Sơn')!;
    const before = stops.at(-3)!.dates.at(-1)!;
    const least = Math.min(...dates.filter((date) => date >= before).map(load));
    expect(load(first.date)).toBe(least);
    // A drafted visit is a two-hour timed activity at that place.
    const activity = draftActivity(draft[0]!, zone, 'Tham quan', 7);
    expect(Date.parse(activity.endsAt!) - Date.parse(activity.startsAt!)).toBe(2 * 3_600_000);
    expect(activity).toMatchObject({ selectedLocationId: draft[0]!.locationId, position: 7 });
  });

  it('keeps the route in day order', async () => {
    const haGiang = MOCK_TRIPS[1]!; // 8–11 Jan 2027; its last two picked places have no activity
    const plan = await createMockPlanRepository().get(haGiang.id);
    const draft = draftPlan(plan, tripDates(haGiang), haGiang.timezone, 'balanced');
    // The stop above them is on day 3 and day 4 is free, so both go on day 4, in route order,
    // not back on day 1 where the route would turn round.
    expect(draft.map(({ name, date, time }) => [name, date, time])).toEqual([
      ['Dinh thự họ Vương', '2027-01-11', '08:30'],
      ['Cổng trời Quản Bạ', '2027-01-11', '13:30'],
    ]);
  });

  it('drafts nothing once every place has an activity', async () => {
    const plan = await createMockPlanRepository().get(trip.id);
    const full = {
      ...plan,
      activities: plan.selected_locations.map((location, index) => ({
        ...plan.activities[0]!,
        id: `a-${index}`,
        selected_location_id: location.id,
      })),
    };
    expect(draftPlan(full, tripDates(trip), zone, 'balanced')).toEqual([]);
  });
});

describe('auto plan dialog', () => {
  it('adds the kept visits to the itinerary', async () => {
    window.history.pushState({}, '', `/app/trips/${trip.id}/itinerary?view=all`);
    const trips = createMockTripsRepository();
    const plan = await planWithNewPlaces();
    render(
      <App
        repositories={{
          auth: createMockAuthRepository(),
          trips,
          plan,
          fund: createMockFundRepository(),
          crew: createMockCrewRepository(trips),
          account: createMockAccountRepository(),
          weather: createMockWeatherRepository(),
        }}
      />,
    );
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: 'Tuỳ chọn lịch trình' }, { timeout: 15_000 }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Xếp lịch giúp tôi' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Tự xếp lịch trình' }));
    await user.click(dialog.getByRole('radio', { name: /Thong thả/ }));
    const boxes = dialog.getAllByRole('checkbox');
    expect(boxes).toHaveLength(2);
    const dropped = boxes[0]!.closest('label')!.textContent ?? '';
    await user.click(boxes[0]!);
    const add = dialog.getByRole('button', { name: /^Thêm \d+ hoạt động$/ });
    const count = Number(add.textContent?.match(/\d+/)?.[0]);
    expect(count).toBe(boxes.length - 1);
    await user.click(add);
    expect(
      await screen.findByText(`Đã thêm ${count} hoạt động vào lịch trình.`),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Tự xếp lịch trình' })).not.toBeInTheDocument(),
    );
    expect((await screen.findAllByText(/^Tham quan /)).length).toBeGreaterThanOrEqual(count);
    // The place left out was not added.
    const name = dropped.replace(/^\d{2}:\d{2}/, '');
    expect(screen.queryByText(`Tham quan ${name}`)).not.toBeInTheDocument();
  });
});
