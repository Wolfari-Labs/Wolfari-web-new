import type { ReactNode } from 'react';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepositories, RepositoriesProvider } from '@/app/repositories';
import { config } from '@/lib/config';
import i18n from '@/i18n';
import { buildStops, dayJourney, dayVisitNumbers, groupByDay, type Stop } from '../itinerary-model';
import { stopsOnDay } from '../map-model';
import type { Activity, Coordinate, Location, Plan } from '../plan-repository';
import { matchesDayPreview } from '../reorder-model';
import { comparisonJourneys } from './comparison-model';
import { useComparison } from './comparison';
import type { Comparison } from './types';

const timeZone = 'Asia/Ho_Chi_Minh';
const date = '2027-01-03';
const tomorrow = '2027-01-04';
const http = vi.fn<typeof fetch>();
const initialFeature = config.travelDss.optimize;
beforeEach(() => {
  config.travelDss.optimize = true;
  vi.stubGlobal('fetch', http);
});
afterEach(() => {
  config.travelDss.optimize = initialFeature;
  vi.unstubAllGlobals();
  http.mockReset();
});

function fixture(places: (string | null)[] = ['A', 'B', 'C'], after = [0, 2, 1]) {
  const ids = places.map((_, i) => 'v' + i);
  const selected_locations = [...new Set([...places, 'A', 'B', 'C', 'D'])]
    .filter((id): id is string => id !== null)
    .map(
      (id, i) =>
        ({ id, name: 'Place ' + id, latitude: '16', longitude: String(105 + i) }) as Location,
    );
  const activities = places.map(
    (selected_location_id, position) =>
      ({
        id: ids[position],
        selected_location_id,
        position,
        scheduled_date: date,
        starts_at: null,
        ends_at: null,
      }) as Activity,
  );
  const plan = { activities, selected_locations, trip_id: 'trip', plan_version: 3 } as Plan;
  const stops = buildStops(plan, timeZone);
  const order = after.map((index) => ids[index]!);
  const assessment = {
    completeness: 'COMPLETE',
    feasibility: 'INDETERMINATE',
    scheduled: ids.length,
    retained_fixed: 0,
    unplaced: 0,
  } as const;
  const comparison: Comparison = {
    date,
    itemIds: ['day'],
    side: 'proposed',
    preview: {
      id: 'receipt',
      type: 'ROUTE_ORDER',
      can_apply: true,
      applicable: true,
      base_plan_version: 3,
      applied_plan_version: null,
      generated_at: date + 'T00:00:00Z',
      expires_at: date + 'T00:30:00Z',
      counts: {
        requested: ids.length,
        scheduled_checked: 0,
        scheduled_conditional: ids.length,
        retained_fixed: 0,
        unplaced: 0,
      },
      day_results: [],
      input_hash: 'input',
      evidence_hash: 'evidence',
      search_stop_reason: 'COMPLETE',
      proposal_assessment: assessment,
      resulting_plan_assessment: assessment,
      versions: {
        algorithm: 'v1',
        config: 'v1',
        catalog: 'v1',
        enrichment: 'v1',
        graph: null,
        profile: null,
        policy: 'v1',
      },
      recommendation_id: 'receipt',
      trip_id: 'trip',
      status: 'PREVIEWED',
      input_plan_version: 3,
      provider_evidence: [],
      scope: {
        expected_plan_version: 3,
        apply_mode: 'ORDER_ONLY',
        travel_mode: 'WALKING',
        days: [
          {
            scheduled_date: date,
            requested: ids.map((activity_id) => ({ activity_id })),
            movable_activity_ids: [],
            available_windows: [{ starts_at: date + 'T01:00:00Z', ends_at: date + 'T12:00:00Z' }],
          },
        ],
      },
      apply_groups: [
        {
          item_id: 'day',
          before_order: ids,
          resulting_order: order,
          dates: [date],
          operations: [{ type: 'REORDER', activity_ids: order }],
        },
      ],
    },
  };
  return { comparison, plan, stops, timeZone, enabled: true };
}
const labels = (stops: (Stop | null)[]) => stops.map((stop) => stop?.location.id ?? null);

describe('the route after Apply and a fresh Plan read', () => {
  it('numbers all visits across days, resets on a selected day and leaves unscheduled saved pins selectable', () => {
    const { plan, stops } = fixture(['A', null, 'B', 'A', 'C']);
    for (const row of plan.activities.slice(3)) row.scheduled_date = tomorrow;
    const { days } = groupByDay(plan, [date, tomorrow], timeZone);
    const numbers = dayVisitNumbers(days, null);
    expect([...numbers.values()]).toEqual([1, 2, 3, 4, 5]);
    const all = dayJourney([...days.values()], stops, { includeUnscheduled: true });
    expect(labels(all.markers)).toEqual(['A', 'B', 'C', 'D']);
    expect(all.markers.map((s) => s.number)).toEqual([1, 3, 5, 6]);
    expect(all.markers[0]?.visitNumbers).toEqual([1, 4]);
    expect(labels(all.visits)).toEqual(['A', null, 'B', null, 'A', 'C']);
    expect([...all.boundaries]).toEqual([2, 3]);
    expect([...dayVisitNumbers(days, tomorrow).values()]).toEqual([1, 2, 3, 1, 2]);
    const selected = dayJourney([days.get(tomorrow)!], stops);
    expect(selected.markers.map((s) => s.number)).toEqual([1, 2]);
    expect(labels(selected.markers)).toEqual(['A', 'C']);
    expect(stops.map((s) => s.number)).toEqual([1, 2, 3, 4]);
    config.travelDss.optimize = false;
    expect(dayVisitNumbers(days, null).size).toBe(0);
    expect(dayJourney([days.get(tomorrow)!], stops).markers.map((s) => s.number)).toEqual([1, 3]);
  });
  it('keeps ORDER_ONLY positions across a reload, including conflicting times and a day-only slot', () => {
    const { plan } = fixture();
    Object.assign(plan.activities[0]!, {
      scheduled_date: null,
      starts_at: date + 'T14:00:00+07:00',
    });
    Object.assign(plan.activities[2]!, {
      scheduled_date: null,
      starts_at: date + 'T08:00:00+07:00',
    });
    const reload: Plan = JSON.parse(
      JSON.stringify({ ...plan, activities: [...plan.activities].reverse() }),
    );
    const list = groupByDay(reload, [date], timeZone).days.get(date)!;
    expect(list.map((a) => a.id)).toEqual(['v0', 'v1', 'v2']);
    const stops = buildStops(reload, timeZone);
    expect(labels(dayJourney([list], stops).visits)).toEqual(['A', 'B', 'C']);
    expect(labels(stopsOnDay(stops, date, timeZone))).toEqual(['A', 'B', 'C']);
    expect(matchesDayPreview(list, ['v0', 'v1', 'v2'], [])).toBe(true);
    config.travelDss.optimize = false;
    expect(
      groupByDay(reload, [date], timeZone)
        .days.get(date)
        ?.map((a) => a.id),
    ).toEqual(['v2', 'v1', 'v0']);
  });
  it('tracks every repeated visit and preserves gaps without mutating saved pin numbers', () => {
    const { plan, stops, comparison } = fixture(
      ['A', 'A', 'B', 'A', null, 'C'],
      [0, 2, 1, 3, 4, 5],
    );
    const data = comparisonJourneys(comparison, plan, stops, timeZone)!;
    expect(labels(data.proposed.visits)).toEqual(['A', 'B', 'A', null, 'C']);
    expect(data.proposed.markers.map((s) => s.visitNumbers)).toEqual([[1, 3, 4], [2], [6]]);
    expect(data.current.markers.map((s) => s.visitNumbers)).toEqual([[1, 2, 4], [3], [6]]);
    expect(stops.every((s) => !s.visitNumbers)).toBe(true);
    expect(data.sameVisits).toBe(true);
  });
  it('projects a whole cross-day dependency, explicit creation and timing, without moving unselected slots', () => {
    const { plan, stops, comparison } = fixture(['A', 'B', 'C', 'D'], [2, 0, 1, 3]);
    plan.activities[1]!.scheduled_date = tomorrow;
    plan.activities[3]!.scheduled_date = null;
    const group = comparison.preview.apply_groups[0]!;
    group.dates = [date, tomorrow];
    group.before_order = ['v0', 'v1', 'v2'];
    group.resulting_order = ['v2', 'new', 'v1', 'v0'];
    group.operations = [
      {
        type: 'SET_TIME',
        activity_id: 'new',
        starts_at: date + 'T07:00:00Z',
        ends_at: date + 'T08:00:00Z',
      },
      {
        type: 'CREATE_ACTIVITY',
        candidate_visit_id: 'new',
        selected_location_id: 'C',
        scheduled_date: tomorrow,
        duration_minutes: 60,
      },
      { type: 'REORDER', activity_ids: group.resulting_order },
    ];
    comparison.preview.scope.apply_mode = 'ORDER_AND_TIME';
    const saved = JSON.stringify(plan);
    const data = comparisonJourneys(comparison, plan, stops, timeZone)!;
    expect(data.current.rows.map((r) => r.id)).toEqual(['v0', 'v2']);
    expect(data.proposed.rows.map((r) => r.id)).toEqual(['v2', 'new', 'v0']);
    expect(data.proposed.markers[0]?.visitNumbers).toEqual([1, 2]);
    expect(data.sameVisits).toBe(false);
    expect(
      comparisonJourneys({ ...comparison, itemIds: [] }, plan, stops, timeZone)?.proposed.rows,
    ).toEqual(data.current.rows);
    expect(JSON.stringify(plan)).toBe(saved);
  });
  it('keeps start/end anchors separate from visits and does not double-route a coincident anchor', () => {
    const { comparison, plan, stops } = fixture();
    Object.assign(comparison.preview.scope.days[0]!, {
      start_anchor: { selected_location_id: 'A' },
      end_anchor: { selected_location_id: 'D' },
    });
    const pair = comparisonJourneys(comparison, plan, stops, timeZone)!;
    expect(pair.proposed.rows).toHaveLength(3);
    expect(pair.proposed.anchors).toEqual(['A · Place A', 'B · Place D']);
    expect(labels(pair.proposed.visits)).toEqual(['A', 'C', 'B', 'D']);
    expect(pair.proposed.markers.map((s) => s.visitNumbers)).toEqual([['A', 1], [2], [3], ['B']]);
    expect(stops.some((s) => s.visitNumbers)).toBe(false);
  });
  it('drops stale trips, revisions, unknown groups and an inconsistent before-order', () => {
    const { comparison, plan, stops } = fixture();
    expect(
      comparisonJourneys(comparison, { ...plan, trip_id: 'other' }, stops, timeZone),
    ).toBeNull();
    expect(
      comparisonJourneys(comparison, { ...plan, plan_version: 4 }, stops, timeZone),
    ).toBeNull();
    expect(
      comparisonJourneys({ ...comparison, itemIds: ['missing'] }, plan, stops, timeZone),
    ).toBeNull();
    comparison.preview.apply_groups[0]!.before_order.reverse();
    expect(comparisonJourneys(comparison, plan, stops, timeZone)).toBeNull();
  });
});

async function wrapper() {
  const repositories = await createRepositories('api');
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <RepositoriesProvider repositories={repositories}>{children}</RepositoriesProvider>
    </QueryClientProvider>
  );
}
type Wire = { coordinates: Coordinate[]; mode: string };
const parse = (init?: RequestInit) => JSON.parse(String(init?.body)) as Wire;
function road(init?: RequestInit, stale = false, simulated = false) {
  const { coordinates } = parse(init);
  const current = coordinates[1]!.longitude - coordinates[0]!.longitude === 1;
  return Response.json({
    data: {
      distance_m: current ? 2000 : 1000,
      duration_seconds: current ? 600 : 120,
      geometry: coordinates,
    },
    meta: {
      stale,
      is_mock: simulated,
      provider: 'OSRM',
      status: 'SUCCESS',
      attribution: [{ text: 'OpenStreetMap', url: null }],
    },
  });
}

describe('comparison routes through the real Web HTTP adapter', () => {
  it('requests nothing while hidden, then shares road legs and shows a verified time delta in both languages', async () => {
    http.mockImplementation(async (_, init) => road(init));
    const input = fixture();
    const { result, rerender } = renderHook(
      (props: Parameters<typeof useComparison>[0]) => useComparison(props),
      {
        wrapper: await wrapper(),
        initialProps: { ...input, comparison: null } as Parameters<typeof useComparison>[0],
      },
    );
    expect(result.current).toBeNull();
    rerender({ ...input, enabled: false });
    expect(http).not.toHaveBeenCalled();
    rerender(input);
    await waitFor(() => expect(result.current?.legs.every((r) => r.data?.leg)).toBe(true));
    expect(http).toHaveBeenCalledTimes(4);
    for (const [url, init] of http.mock.calls) {
      expect(url).toBe('/api/v1/travel/route');
      expect(parse(init).mode).toBe('WALKING');
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    }
    expect(labels(result.current!.stops)).toEqual(['A', 'C', 'B']);
    const output = render(result.current!.summary);
    await waitFor(() => {
      output.rerender(result.current!.summary);
      expect(screen.getByRole('status')).toHaveTextContent(/tiết kiệm 16/);
    });
    expect(screen.getByText('OpenStreetMap')).toBeVisible();
    await act(async () => {
      await i18n.changeLanguage('en');
    });
    rerender({ ...input, comparison: { ...input.comparison, side: 'current' } });
    output.rerender(result.current!.summary);
    expect(screen.getByRole('status')).toHaveTextContent(/Estimated time saved 16/);
    expect(labels(result.current!.stops)).toEqual(['A', 'B', 'C']);
    expect(http).toHaveBeenCalledTimes(4);
    rerender({ ...input, plan: { ...input.plan, plan_version: 4 } });
    expect(result.current).toBeNull();
  });
  it('uses only two directed requests for A → B → A, preserving both legs on the map', async () => {
    const input = fixture(['A', 'B', 'A'], [0, 1, 2]);
    http.mockImplementation(async (_, init) => road(init));
    const { result } = renderHook(() => useComparison(input), { wrapper: await wrapper() });
    await waitFor(() => expect(result.current?.legs.every((r) => r.data?.leg)).toBe(true));
    expect(http).toHaveBeenCalledTimes(2);
    expect(result.current?.legs.map((r) => r.data?.leg?.geometry.map((p) => p.longitude))).toEqual([
      [105, 106],
      [106, 105],
    ]);
    expect(result.current?.stops[0]?.visitNumbers).toEqual([1, 3]);
  });
  it('never sends a shortcut through missing coordinates or reports savings for gaps', async () => {
    const input = fixture(['A', 'B', 'C'], [2, 1, 0]);
    input.stops[1]!.coordinate = null;
    const { result } = renderHook(() => useComparison(input), { wrapper: await wrapper() });
    expect(http).not.toHaveBeenCalled();
    expect(result.current?.legs).toHaveLength(2);
    render(result.current!.summary);
    expect(screen.getByRole('status')).toHaveTextContent(/Chưa xác minh/);
  });
  it.each(['stale', 'invalid geometry', 'outage', 'mock evidence', 'mock route'])(
    'suppresses estimates for %s',
    async (reason) => {
      const input = fixture();
      if (reason === 'mock evidence')
        input.comparison.preview.provider_evidence = [
          { is_mock: true } as Comparison['preview']['provider_evidence'][number],
        ];
      http.mockImplementation(async (_, init) => {
        if (reason === 'outage')
          return Response.json({ error: { code: 'SERVICE_UNAVAILABLE' } }, { status: 503 });
        if (reason === 'invalid geometry')
          return Response.json({
            data: { geometry: [], duration_seconds: 120, distance_m: 1000 },
            meta: {},
          });
        return road(init, reason === 'stale', reason === 'mock route');
      });
      const { result } = renderHook(() => useComparison(input), { wrapper: await wrapper() });
      const output = render(result.current!.summary);
      await waitFor(() => {
        output.rerender(result.current!.summary);
        expect(screen.getByRole('status')).toHaveTextContent(/Chưa xác minh/);
      });
      expect(screen.queryByText(/tiết kiệm/)).toBeNull();
      if (reason === 'invalid geometry' || reason === 'mock route')
        expect(result.current!.legs).toHaveLength(0);
      if (reason === 'mock route') expect(screen.getByRole('status')).toHaveTextContent(/mô phỏng/);
    },
  );
  it('limits the initial load and stops later batches after a rate limit', async () => {
    const places = Array.from({ length: 14 }, (_, i) => String.fromCharCode(65 + i));
    const input = fixture(places, places.map((_, i) => i).reverse());
    http.mockImplementation(async () =>
      Response.json({ error: { code: 'RESOURCE_EXHAUSTED' } }, { status: 429 }),
    );
    const { result } = renderHook(() => useComparison(input), { wrapper: await wrapper() });
    await waitFor(() => expect(result.current?.legs.every((r) => r.isError)).toBe(true));
    expect(http).toHaveBeenCalledTimes(6);
    render(result.current!.summary);
    expect(screen.getByRole('status')).toHaveTextContent(/Chưa xác minh/);
  });
});
