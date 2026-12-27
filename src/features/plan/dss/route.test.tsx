import type { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepositories, RepositoriesProvider } from '@/app/repositories';
import { config } from '@/lib/config';
import { buildStops, dayJourney, groupByDay, type Stop } from '../itinerary-model';
import { stopsOnDay } from '../map-model';
import type { Plan } from '../plan-repository';
import { matchesDayPreview } from '../reorder-model';
import {
  activity,
  at,
  DATES,
  day,
  location,
  planOf,
  proposal,
  uuid,
  visit,
  ZONE,
} from './planner.fixtures';
import { plannedDays } from './proposal-model';
import type { PlannerState } from './use-planner';
import { usePlannerMap } from './use-planner-map';

const http = vi.fn<typeof fetch>();
const flags = { ...config.travelDss };
beforeEach(() => {
  config.travelDss.optimize = true;
  vi.stubGlobal('fetch', http);
});
afterEach(() => {
  Object.assign(config.travelDss, flags);
  vi.unstubAllGlobals();
  http.mockReset();
});
const [A, B, C, D] = [uuid(1), uuid(2), uuid(3), uuid(4)];
const places = ['A', 'B', 'C', 'D'].map((name, index) => location(index + 1, name));
const labels = (stops: (Stop | null)[]) => stops.map((stop) => stop?.location.name ?? null);
const visits = (list: (string | null)[]) =>
  planOf(
    places,
    list.map((selected_location_id, n) =>
      activity(10 + n, 'v' + n, { selected_location_id, scheduled_date: DATES[0] }),
    ),
  );

describe('the route after a plan is used and read again', () => {
  it('numbers all visits across days, starts again on one day and keeps unplanned pins', () => {
    const plan = visits([A, null, B, A, C]);
    for (const row of plan.activities.slice(3)) row.scheduled_date = DATES[1];
    const stops = buildStops(plan, ZONE);
    const { days } = groupByDay(plan, DATES.slice(0, 2), ZONE);
    const all = dayJourney([...days.values()], stops, { includeUnscheduled: true });
    expect(labels(all.markers)).toEqual(['A', 'B', 'C', 'D']);
    expect(all.markers.map((stop) => stop.number)).toEqual([1, 3, 5, 6]);
    expect(all.markers[0]?.visitNumbers).toEqual([1, 4]);
    expect(labels(all.visits)).toEqual(['A', null, 'B', null, 'A', 'C']);
    expect([...all.boundaries]).toEqual([2, 3]);
    const one = dayJourney([days.get(DATES[1])!], stops);
    expect(one.markers.map((stop) => stop.number)).toEqual([1, 2]);
    expect(stops.map((stop) => stop.number)).toEqual([1, 2, 3, 4]);
    config.travelDss.optimize = false;
    const plain = dayJourney([days.get(DATES[1])!], stops).markers;
    expect(plain.map((stop) => stop.number)).toEqual([1, 3]);
  });

  it('keeps the saved order across a reload, whatever the times say', () => {
    const plan = visits([A, B, C]);
    Object.assign(plan.activities[0]!, { scheduled_date: null, starts_at: at('14:00') });
    Object.assign(plan.activities[2]!, { scheduled_date: null, starts_at: at('08:00') });
    const reload = JSON.parse(
      JSON.stringify({ ...plan, activities: [...plan.activities].reverse() }),
    ) as Plan;
    const order = () => groupByDay(reload, DATES, ZONE).days.get(DATES[0])!;
    const ids = [10, 11, 12].map(uuid);
    expect(order().map((item) => item.id)).toEqual(ids);
    const stops = buildStops(reload, ZONE);
    expect(labels(dayJourney([order()], stops).visits)).toEqual(['A', 'B', 'C']);
    expect(labels(stopsOnDay(stops, DATES[0], ZONE))).toEqual(['A', 'B', 'C']);
    expect(matchesDayPreview(order(), ids, [])).toBe(true);
    config.travelDss.optimize = false;
    expect(order().map((item) => item.id)).toEqual([...ids].reverse());
  });
});

describe('the suggested day on the map', () => {
  const plan = planOf(places);
  const stops = buildStops(plan, ZONE);
  const value = proposal([
    day([
      visit(21, C, '08:00', '09:00'),
      visit(22, A, '10:00', '11:00'),
      visit(23, D, '12:00', '13:00'),
    ]),
  ]);
  const state = (patch: Partial<PlannerState> = {}) =>
    ({
      open: true,
      proposal: value,
      days: plannedDays(value, plan, stops, ZONE),
      day: DATES[0],
      side: 'after',
      ...patch,
    }) as PlannerState;

  async function draw(planner: PlannerState, showRoute = true) {
    const repositories = await createRepositories('api');
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <RepositoriesProvider repositories={repositories}>{children}</RepositoriesProvider>
      </QueryClientProvider>
    );
    return renderHook((props: PlannerState) => usePlannerMap(props, plan, stops, ZONE, showRoute), {
      wrapper,
      initialProps: planner,
    });
  }

  it('asks for the roads of the side on show only, and switches to the saved order', async () => {
    http.mockImplementation(async () =>
      Response.json({ data: null, meta: { status: 'NO_RESULT', warnings: [] } }),
    );
    const { result, rerender } = await draw(state());
    expect(labels(result.current!.stops)).toEqual(['C', 'A', 'D']);
    expect(result.current!.stops.map((stop) => stop.number)).toEqual([1, 2, 3]);
    await waitFor(() => expect(http).toHaveBeenCalledTimes(2));
    rerender(state({ side: 'before' }));
    expect(labels(result.current!.stops)).toEqual(['A', 'C', 'D']);
    // A → C and C → D are new; nothing is asked twice.
    await waitFor(() => expect(http).toHaveBeenCalledTimes(4));
  });

  it('stays out of the way without a plan, with the panel closed or the route hidden', async () => {
    expect((await draw(state({ open: false }))).result.current).toBeNull();
    expect((await draw(state({ proposal: null }))).result.current).toBeNull();
    const hidden = await draw(state(), false);
    expect(hidden.result.current?.legs).toEqual([]);
    expect(http).not.toHaveBeenCalled();
  });
});
