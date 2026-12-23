import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRepositories, RepositoriesProvider } from '@/app/repositories';
import { searchFrame } from './map-model';
import {
  createApiPlanRepository,
  EXPLORE_LIMIT,
  isSelectedPlace,
  serializedFrame,
  type BBox,
  type Location,
  type PlaceResult,
} from './plan-repository';
import { planKeys, useExplorePlaces, usePlaceSearch } from './queries';

// Exercise the actual repository, API client and URL serialization. Only the HTTP boundary is fake.
const http = vi.fn<typeof fetch>();
const plan = createApiPlanRepository();
const trip = 'current-trip';
const hanoi: BBox = [105.8481, 21.0283, 105.8524, 21.0311];
const danang: BBox = [108.1, 16, 108.3, 16.2];
const near = { longitude: 105.85, latitude: 21.03 };
const place: PlaceResult = {
  id: 'branch-1',
  provider: 'WOLFARI',
  name: 'Highlands',
  coordinates: near,
  selection_token: 'fixture-token',
  activity_type: 'MEAL',
  attribution: 'OpenStreetMap',
  category: 'cafe',
  category_label: 'Cà phê',
  coord_verified: true,
  dress_code_hint: '',
  tier: 1,
};

beforeEach(() => {
  http.mockReset();
  vi.stubGlobal('fetch', http);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function page(meta: Record<string, unknown> = {}, data = [place]) {
  return Response.json({
    data,
    meta: { status: 'SUCCESS', provider: 'WOLFARI', stale: false, ...meta },
  });
}

function request(index = 0) {
  const [input, init] = http.mock.calls[index]!;
  const url = new URL(String(input), window.location.origin);
  expect(url.pathname).toBe('/api/v1/trips/' + trip + '/places/search');
  expect(init?.method).toBe('GET');
  return Object.fromEntries(url.searchParams);
}

describe('place search HTTP contract', () => {
  it('sends a precise accepted viewport and the hard limit even without a keyword', async () => {
    const signal = new AbortController().signal;
    const items = Array.from({ length: 150 }, (_, index) => ({ ...place, id: String(index) }));
    http.mockResolvedValueOnce(page({}, items));
    const result = await plan.explorePlaces(
      trip,
      { bbox: searchFrame(hanoi)!, category: 'cafe', q: '  ' },
      signal,
    );
    expect(http).toHaveBeenCalledOnce();
    expect(http.mock.calls[0]![1]?.signal).toBe(signal);
    expect(request()).toEqual({
      bbox: '105.84810000,21.02830000,105.85240000,21.03110000',
      category: 'cafe',
      limit: '10',
    });
    expect(EXPLORE_LIMIT).toBe(10);
    expect(result.items).toEqual(items.slice(0, 10));
    expect(result.meta.bbox_truncated).toBe(true);
  });

  it('sends the keyword with its category and viewport and keeps server-side truncation and warnings', async () => {
    http.mockResolvedValueOnce(
      page({
        scope: 'viewport',
        warnings: ['POI_IMAGES_UNAVAILABLE'],
        stale: true,
        bbox_truncated: true,
      }),
    );
    const result = await plan.explorePlaces(trip, {
      bbox: danang,
      category: 'restaurant',
      q: '  Bún & phở  ',
    });
    expect(request()).toEqual({
      bbox: serializedFrame(danang),
      category: 'restaurant',
      q: 'Bún & phở',
      scope: 'viewport',
      limit: '10',
    });
    expect(result).toEqual({
      items: [place],
      meta: {
        status: 'SUCCESS',
        scope: 'viewport',
        warnings: ['POI_IMAGES_UNAVAILABLE'],
        stale: true,
        bbox_truncated: true,
      },
    });
  });

  it('accepts a wide named viewport while keeping no-name browsing bounded', async () => {
    const frame: BBox = [102, 8, 110, 23.5];
    expect(searchFrame(frame)).toBeNull();
    expect(searchFrame(frame, true)).toEqual(frame);
    http.mockResolvedValueOnce(page({ scope: 'viewport', search_area: { kind: 'FRAME' } }));
    const result = await plan.explorePlaces(trip, { bbox: frame, category: 'all', q: 'Hồ Tây' });
    expect(request()).toMatchObject({
      scope: 'viewport',
      q: 'Hồ Tây',
      category: 'all',
      bbox: serializedFrame(frame, true),
    });
    expect(result.meta.area).toBe('FRAME');
  });

  it('uses a real trip anchor or explicit nationwide scope, retaining pagination and exclusions', async () => {
    http
      .mockResolvedValueOnce(
        page({ search_area: { kind: 'NATIONWIDE', widened: true }, next_cursor: 'page_2' }),
      )
      .mockResolvedValueOnce(page({ scope: 'nationwide' }));
    const local = await plan.explorePlaces(trip, {
      bbox: null,
      category: 'all',
      q: 'Hồ Tây',
      near,
      exclude: ['cat-1', 'cat-2'],
    });
    expect(request()).toEqual({
      latitude: '21.03',
      longitude: '105.85',
      category: 'all',
      limit: '10',
      q: 'Hồ Tây',
      exclude: 'cat-1,cat-2',
    });
    expect(local.meta).toMatchObject({ area: 'NATIONWIDE', widened: true, nextCursor: 'page_2' });
    await plan.explorePlaces(trip, { bbox: null, category: 'all', q: 'Hồ Tây', cursor: 'page_2' });
    expect(request(1)).toEqual({
      scope: 'nationwide',
      q: 'Hồ Tây',
      category: 'all',
      limit: '10',
      cursor: 'page_2',
    });
    await expect(plan.explorePlaces(trip, { bbox: null, category: 'all' })).rejects.toMatchObject({
      code: 'INVALID_BBOX',
    });
    expect(http).toHaveBeenCalledTimes(2);
  });

  it.each<[BBox]>([
    [[105, 20, 105, 21]],
    [[105, 21, 106, 20]],
    [[105, 20, 107.0001, 21]],
    [[105, 20, 106, 22.0001]],
    [[179, 0, 181, 1]],
    [[105, -91, 106, -90]],
    [[Number.NaN, 0, 1, 1]],
    [[105, 20, 105.000000001, 21]],
  ])('rejects an invalid serialized bbox %j before fetch', async (bbox) => {
    await expect(plan.explorePlaces(trip, { bbox, category: 'tourism' })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_BBOX',
    });
    expect(http).not.toHaveBeenCalled();
  });

  it('keeps nearby typeahead separate from an explicit nationwide query, even when near is supplied', async () => {
    http.mockResolvedValueOnce(page()).mockResolvedValueOnce(page({ scope: 'nationwide' }));
    await expect(plan.searchPlaces(trip, { q: ' Highlands ', near })).resolves.toEqual([place]);
    expect(request()).toEqual({
      q: 'Highlands',
      category: 'all',
      latitude: '21.03',
      longitude: '105.85',
      limit: '8',
    });
    await expect(
      plan.searchPlacePage(trip, { q: ' Highlands ', near, nationwide: true }),
    ).resolves.toMatchObject({ items: [place], meta: { scope: 'nationwide' } });
    expect(request(1)).toEqual({
      q: 'Highlands',
      category: 'all',
      scope: 'nationwide',
      limit: '8',
    });
  });

  describe.each(['viewport', 'nationwide'] as const)('%s scope', (scope) => {
    it.each(['missing', 'mismatched', 'rejected'])(
      'fails closed when scope is %s and never retries unscoped',
      async (mode) => {
        const other = scope === 'viewport' ? 'nationwide' : 'viewport';
        http.mockResolvedValueOnce(
          mode === 'rejected'
            ? Response.json(
                { error: { code: 'VALIDATION_FAILED' }, meta: { correlation_id: 'old-gateway' } },
                { status: 400 },
              )
            : page(mode === 'missing' ? {} : { scope: other }),
        );
        const result =
          scope === 'viewport'
            ? plan.explorePlaces(trip, { bbox: hanoi, category: 'cafe', q: 'Highlands' })
            : plan.searchPlacePage(trip, { q: 'Highlands', nationwide: true });
        await expect(result).rejects.toMatchObject({
          status: 503,
          code: 'PLACES_SCOPE_UNSUPPORTED',
          ...(mode === 'rejected' ? { correlationId: 'old-gateway' } : {}),
        });
        expect(request().scope).toBe(scope);
        expect(http).toHaveBeenCalledOnce();
      },
    );
  });

  it.each(['ERROR', 'NO_RESULT', 'UNKNOWN'])(
    'does not expose selectable rows on HTTP 200 with status %s',
    async (status) => {
      http.mockResolvedValueOnce(page({ status, warnings: ['POI_CATALOG_UNAVAILABLE'] }));
      const result = await plan.explorePlaces(trip, { bbox: danang, category: 'tourism' });
      expect(result.items).toEqual([]);
      expect(result.meta.status).toBe(status === 'NO_RESULT' ? 'NO_RESULT' : 'ERROR');
      expect(result.meta.warnings).toEqual(['POI_CATALOG_UNAVAILABLE']);
    },
  );
});

async function queryFixture() {
  const repositories = await createRepositories('api');
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <RepositoriesProvider repositories={repositories}>{children}</RepositoriesProvider>
    </QueryClientProvider>
  );
  return { client, wrapper };
}

describe('place cache and identity', () => {
  it('partitions the key by trip, mode, frame, category, keyword, limit and nearby centre', () => {
    const frame = serializedFrame(hanoi);
    const key = planKeys.explore(trip, 'cafe', frame, 'tea');
    expect(key).toContain(10);
    const keys = [
      key,
      planKeys.explore('other', 'cafe', frame, 'tea'),
      planKeys.explore(trip, 'tourism', frame, 'tea'),
      planKeys.explore(trip, 'cafe', serializedFrame(danang), 'tea'),
      planKeys.explore(trip, 'cafe', frame, 'coffee'),
      planKeys.search(trip, 'tea', near),
      planKeys.search(trip, 'tea', { ...near, latitude: 16 }),
      planKeys.search(trip, 'tea', { ...near, longitude: 108 }),
      planKeys.search(trip, 'tea', null),
      planKeys.search('other', 'tea', near),
      planKeys.search(trip, 'coffee', near),
    ];
    expect(new Set(keys.map((entry) => JSON.stringify(entry))).size).toBe(keys.length);
  });

  it('never offers another frame as placeholder and reuses a fresh frame after a Plan invalidation', async () => {
    const { client, wrapper } = await queryFixture();
    http.mockResolvedValueOnce(page({ scope: 'viewport' }));
    const hook = renderHook(({ box, q }) => useExplorePlaces(trip, box, 'cafe', true, q), {
      wrapper,
      initialProps: { box: hanoi, q: '  Highlands ' },
    });
    await waitFor(() => expect(hook.result.current.data?.items).toEqual([place]));
    const key = planKeys.explore(trip, 'cafe', serializedFrame(hanoi), 'Highlands');
    expect(client.getQueryData(key)).toEqual(hook.result.current.data);
    await act(async () => {
      await client.invalidateQueries({ queryKey: planKeys.plan(trip) });
    });
    expect(http).toHaveBeenCalledOnce();
    let release!: (response: Response) => void;
    http.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    hook.rerender({ box: danang, q: 'Highlands' });
    expect(hook.result.current.isFetching).toBe(true);
    expect(hook.result.current.isPlaceholderData).toBe(false);
    expect(hook.result.current.data).toBeUndefined();
    expect(request(1).bbox).toBe(serializedFrame(danang));
    const pending = http.mock.calls[1]![1]?.signal;
    hook.rerender({ box: [100, 10, 110, 20], q: '' });
    expect(pending?.aborted).toBe(true);
    expect(hook.result.current.data).toBeUndefined();
    hook.rerender({ box: hanoi, q: 'x' });
    expect(hook.result.current.data).toBeUndefined();
    hook.rerender({ box: hanoi, q: 'Highlands' });
    await act(async () => {
      release(page({ scope: 'viewport' }, [{ ...place, id: 'late' }]));
    });
    expect(hook.result.current.data?.items).toEqual([place]);
    expect(http).toHaveBeenCalledTimes(2);
  });

  it('discards a placeholder when the centre or trip changes even if keepPrevious is requested', async () => {
    const { wrapper } = await queryFixture();
    http.mockResolvedValueOnce(page());
    const hook = renderHook(
      ({ tripId, centre }) => usePlaceSearch(tripId, 'Highlands', centre, { keepPrevious: true }),
      {
        wrapper,
        initialProps: { tripId: trip, centre: near },
      },
    );
    await waitFor(() => expect(hook.result.current.data).toEqual([place]));
    http.mockResolvedValueOnce(page({}, [{ ...place, id: 'different-city' }]));
    const south = { longitude: 108.2, latitude: 16.06 };
    hook.rerender({ tripId: trip, centre: south });
    expect(hook.result.current.data).toBeUndefined();
    expect(hook.result.current.isPlaceholderData).toBe(false);
    await waitFor(() => expect(hook.result.current.data?.[0]?.id).toBe('different-city'));
    http.mockResolvedValueOnce(page({ status: 'NO_RESULT' }, []));
    hook.rerender({ tripId: 'other', centre: south });
    expect(hook.result.current.data).toBeUndefined();
    expect(hook.result.current.isPlaceholderData).toBe(false);
    await waitFor(() => expect(hook.result.current.data).toEqual([]));
  });

  it('matches only provider plus provider_place_id, independent of name and manual pins', () => {
    const saved: Location = {
      id: 'saved-stop',
      trip_id: trip,
      source: 'PROVIDER',
      name: 'Edited name',
      provider: 'WOLFARI',
      provider_place_id: place.id,
      address: null,
      latitude: null,
      longitude: null,
      opening_hours: null,
      fetched_at: null,
      metadata: {},
      plan_version: 1,
    };
    expect(isSelectedPlace([saved], place)).toBe(true);
    expect(isSelectedPlace([saved], { ...place, provider: 'GEOAPIFY' })).toBe(false);
    expect(isSelectedPlace([{ ...saved, name: place.name }], { ...place, id: 'branch-2' })).toBe(
      false,
    );
    expect(
      isSelectedPlace(
        [{ ...saved, source: 'MANUAL', name: place.name, provider: null, provider_place_id: null }],
        place,
      ),
    ).toBe(false);
  });
});
