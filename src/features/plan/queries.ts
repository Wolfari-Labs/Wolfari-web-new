import { useEffect, useEffectEvent } from 'react';
import {
  type QueryClient,
  skipToken,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { tripKeys } from '@/features/trips/queries';
import { EXPLORE_LIMIT, serializedFrame } from './plan-repository';
import { isApiError } from '@/lib/api/client';
import type { Stop } from './itinerary-model';
import type { Shift } from './schedule-model';
import type {
  ActivityChange,
  BBox,
  Coordinate,
  DressCodeInput,
  ExploreCategory,
  NewActivity,
  PinInput,
  Plan,
  RouteMode,
} from './plan-repository';
import type { SuggestionKind } from './suggestions-model';

export const planKeys = {
  plan: (tripId: string) => ['plan', tripId] as const,
  // Do not refetch the old revision when a write invalidates the Plan.
  conflicts: (tripId: string, version?: number, mode: RouteMode = 'DRIVING') =>
    ['plan-conflicts', tripId, version, mode] as const,
  search: (tripId: string, q: string, near?: Stop['coordinate'], cursor?: string) =>
    [
      'places',
      tripId,
      'search',
      q,
      near?.latitude ?? null,
      near?.longitude ?? null,
      cursor ?? null,
    ] as const,
  explore: (
    tripId: string,
    category: ExploreCategory,
    frame: string | null,
    q: string,
    cursor?: string,
    exclude: string[] = [],
    near?: Coordinate,
  ) =>
    [
      'places',
      tripId,
      'explore',
      category,
      frame,
      q,
      EXPLORE_LIMIT,
      cursor ?? null,
      exclude,
      near?.latitude ?? null,
      near?.longitude ?? null,
    ] as const,
  route: (mode: RouteMode, points: string) => ['route', mode, points] as const,
  // Outside the plan key: a Plan refresh must not clear the notice, nor refetch every image.
  writeConflict: (tripId: string) => ['plan-write-conflict', tripId] as const,
  dressImage: (tripId: string, dressCodeId: string, version: number) =>
    ['dress-image', tripId, dressCodeId, version] as const,
};

export function usePlan(tripId: string, enabled = true) {
  const { plan } = useRepositories();
  return useQuery({
    queryKey: planKeys.plan(tripId),
    queryFn: ({ signal }) => plan.get(tripId, signal),
    enabled: enabled && Boolean(tripId),
  });
}

/** Sidebar, overview and itinerary share one advisory read per loaded Plan revision. */
export function usePlanConflicts(tripId: string, version?: number, mode: RouteMode = 'DRIVING') {
  const { plan } = useRepositories();
  const queryClient = useQueryClient();
  const result = useQuery({
    queryKey: planKeys.conflicts(tripId, version, mode),
    queryFn: async ({ signal }) => {
      // An error without cached data is immediately stale in TanStack Query. Cache the
      // unavailable state briefly so each panel does not call a failing service in turn.
      const data = await plan.conflicts(tripId, signal, mode).catch((error: unknown) => {
        if (signal.aborted || !isApiError(error)) throw error;
        return null;
      });
      if (data === null) return null;
      if (data.plan_version === version) return data;
      // A collaborator may have edited the plan between our two GETs. A read from a
      // lagging replica must never replace newer data or attach warnings to the wrong rows.
      const key = planKeys.plan(tripId);
      if (
        version !== undefined &&
        data.plan_version > version &&
        queryClient.getQueryData<Plan>(key)?.plan_version === version &&
        !signal.aborted
      ) {
        void queryClient.invalidateQueries({ queryKey: key, exact: true });
      }
      return null;
    },
    enabled: version !== undefined && Boolean(tripId),
    staleTime: (query) => (query.state.data === null ? 10_000 : 60_000),
    gcTime: 60_000,
    retry: false,
    retryOnMount: false,
  });
  return {
    data: result.isError ? undefined : result.data,
    unavailable: result.isError || result.data === null,
  };
}

export const isVersionConflict = (error: unknown) => isApiError(error, 'VERSION_CONFLICT');

/**
 * Whether a Plan write on this trip was refused because someone else saved first. The Plan is
 * read again right away; the flag keeps a notice on screen until the user dismisses it.
 */
export function usePlanWriteConflict(tripId: string) {
  const queryClient = useQueryClient();
  const flag = useQuery({
    queryKey: planKeys.writeConflict(tripId),
    queryFn: () => false,
    enabled: false,
  });
  return {
    conflicted: flag.data === true,
    dismiss: () => queryClient.setQueryData(planKeys.writeConflict(tripId), false),
  };
}

// A Plan write also changes the Trip's export revision. Refresh both canonical records,
// without re-running discovery, image, membership or invitation queries.
export async function refreshPlanAndTrip(queryClient: QueryClient, tripId: string) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: planKeys.plan(tripId), exact: true }),
    queryClient.invalidateQueries({ queryKey: tripKeys.detail(tripId), exact: true }),
  ]);
}

/**
 * Runs a Plan write against the version on screen. Whatever the outcome, the Plan is read again:
 * the server is the only source of truth, and a 409 means someone else saved in between.
 */
export function usePlanWrite<Input, Result = unknown>(
  tripId: string,
  run: (version: number, input: Input) => Promise<Result>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => {
      const current = queryClient.getQueryData<Plan>(planKeys.plan(tripId));
      if (!current) throw new Error('Plan not loaded');
      return run(current.plan_version, input);
    },
    onError: (error) => {
      if (isVersionConflict(error)) queryClient.setQueryData(planKeys.writeConflict(tripId), true);
    },
    onSettled: () => refreshPlanAndTrip(queryClient, tripId),
  });
}

export function useCreateActivity(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, input: NewActivity) =>
    plan.createActivity(tripId, version, input),
  );
}

export function useUpdateActivity(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(
    tripId,
    (version, input: { id: string; change: ActivityChange; version?: number }) =>
      plan.updateActivity(tripId, input.version ?? version, input.id, input.change),
  );
}

/** Saves a new whole-Plan order (every activity id). */
export function useReorderActivities(tripId: string, baseVersion?: number) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, activityIds: string[]) =>
    plan.reorderActivities(tripId, baseVersion ?? version, activityIds),
  );
}

/**
 * Saves new times for one or more activities: the one that was moved, then those it pushed back.
 * Each PATCH runs on the version the one before it produced; the first carries the day, the times
 * and the position together, so a move to another day is atomic.
 */
export function useShiftActivities(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, async (version, shifts: Shift[]) => {
    let current = version;
    for (const { id, change } of shifts)
      current = (await plan.updateActivity(tripId, current, id, change)).plan_version;
  });
}

export function useDeleteActivity(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (_version, input: { id: string; version: number }) =>
    plan.deleteActivity(tripId, input.version, input.id),
  );
}

export function useToggleActivity(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, input: { id: string; done: boolean }) =>
    plan.setCompletion(tripId, version, input.id, input.done ? 'COMPLETED' : 'TODO'),
  );
}

export function useSelectPlace(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, token: string) => plan.selectPlace(tripId, version, token));
}

export function useRemoveLocation(tripId: string, baseVersion?: number) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, locationId: string) =>
    plan.removeLocation(tripId, baseVersion ?? version, locationId),
  );
}

/** Saves a new route order (every selected location id, once). */
export function useReorderLocations(tripId: string, baseVersion?: number) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, locationIds: string[]) =>
    plan.reorderLocations(tripId, baseVersion ?? version, locationIds),
  );
}

/** Adds a pin (`id` null) or changes one already in the trip. */
export function useSavePin(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, input: { id: string | null; pin: PinInput }) =>
    input.id
      ? plan.updatePin(tripId, version, input.id, input.pin)
      : plan.createPin(tripId, version, input.pin),
  );
}

// A catalogue release can invalidate the cursor and the cached first page in one step.
export function useRestartPlaceSearch(
  error: unknown,
  firstPage: readonly unknown[] | null,
  reset: () => void,
) {
  const client = useQueryClient();
  const stale = Boolean(
    firstPage &&
    isApiError(error) &&
    error.details &&
    typeof error.details === 'object' &&
    'reason' in error.details &&
    error.details.reason === 'PLACES_CURSOR_STALE',
  );
  const restart = useEffectEvent(() => {
    if (!firstPage) return;
    void client.invalidateQueries({ queryKey: firstPage, exact: true });
    reset();
  });
  useEffect(() => {
    if (stale) restart();
  }, [stale]);
}

export function usePlaceSearch(
  tripId: string,
  q: string,
  near?: Stop['coordinate'],
  { keepPrevious = false, cursor }: { keepPrevious?: boolean; cursor?: string } = {},
) {
  const { plan } = useRepositories();
  const term = q.trim();
  const query = useQuery({
    queryKey: planKeys.search(tripId, term, near, cursor),
    queryFn: ({ signal }) =>
      plan.searchPlacePage(
        tripId,
        { q: term, ...(near ? { near } : { nationwide: true }), ...(cursor ? { cursor } : {}) },
        signal,
      ),
    enabled: Boolean(tripId) && term.length >= 2,
    staleTime: 5 * 60_000,
    retry: false,
    // A previous search may only be shown as a non-interactive placeholder at the same centre.
    placeholderData: (page, previous) =>
      keepPrevious &&
      term.length >= 2 &&
      previous?.queryKey[1] === tripId &&
      previous.queryKey[4] === (near?.latitude ?? null) &&
      previous.queryKey[5] === (near?.longitude ?? null)
        ? page
        : undefined,
  });
  return { ...query, data: query.data?.items, meta: query.data?.meta };
}

/** Look up the saved ID directly, even when the name or search ranking has changed. */
export function useStopPhoto(tripId: string, stop: Stop) {
  const { plan } = useRepositories();
  const { provider, provider_place_id: key } = stop.location;
  const photo = useQuery({
    queryKey: ['places', tripId, 'detail', provider, key],
    queryFn: key ? ({ signal }) => plan.getPlace(tripId, key, signal) : skipToken,
    enabled: Boolean(tripId && provider === 'WOLFARI' && key),
    retry: false,
    staleTime: 5 * 60_000,
  });
  return photo.data && photo.data.id === key && photo.data.provider === provider
    ? (photo.data.hero_image ?? null)
    : null;
}

/** A null frame identifies a name search. Only submitted requests change the cache key. */
export function useExplorePlaces(
  tripId: string,
  bbox: BBox | null,
  category: ExploreCategory,
  enabled: boolean,
  q = '',
  cursor?: string,
  exclude: string[] = [],
  near?: Coordinate,
) {
  const { plan } = useRepositories();
  const term = q.trim();
  const frame = serializedFrame(bbox, Boolean(term));
  const valid =
    enabled && Boolean(tripId) && (bbox ? Boolean(frame) : Boolean(term)) && term.length !== 1;
  const result = useQuery({
    queryKey: planKeys.explore(tripId, category, frame, term, cursor, exclude, near),
    queryFn: ({ signal }) => {
      if (!valid) throw new Error('No valid search area or name');
      return plan.explorePlaces(
        tripId,
        {
          bbox,
          category,
          ...(near ? { near } : {}),
          ...(term ? { q: term } : {}),
          ...(cursor ? { cursor } : {}),
          ...(exclude.length ? { exclude } : {}),
        },
        signal,
      );
    },
    enabled: valid,
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  return { ...result, data: valid ? result.data : undefined };
}

const pointKey = (point: Coordinate) =>
  `${point.latitude.toFixed(6)},${point.longitude.toFixed(6)}`;
/** The cache key of one leg, to read a route that was already fetched. */
export const legKey = (mode: RouteMode, from: Coordinate, to: Coordinate) =>
  planKeys.route(mode, [pointKey(from), pointKey(to)].join('|'));

/**
 * Legs between consecutive stops for one way of travelling; a leg is undefined while loading or
 * without coordinates.
 */
export function useRouteLegs(
  stops: ReadonlyArray<Pick<Stop, 'coordinate'> | null>,
  mode: RouteMode = 'DRIVING',
) {
  const { plan } = useRepositories();
  // Repeated visits can share a leg (A → B → A → B). Subscribe once per distinct
  // directed pair, then project results back onto every occurrence in the itinerary.
  const unique = new Map<string, number>();
  const pairs: { key: string; from: Coordinate | null; to: Coordinate | null }[] = [];
  const indexes = stops.slice(1).map((stop, index) => {
    const from = stops[index]?.coordinate ?? null;
    const to = stop?.coordinate ?? null;
    const key = from && to ? [pointKey(from), pointKey(to)].join('|') : '-';
    const cached = unique.get(key);
    if (cached !== undefined) return cached;
    unique.set(key, pairs.length);
    pairs.push({ key, from, to });
    return pairs.length - 1;
  });
  const results = useQueries({
    queries: pairs.map(({ key, from, to }) => ({
      queryKey: planKeys.route(mode, key),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        from && to ? plan.route([from, to], mode, signal) : Promise.resolve(null),
      enabled: Boolean(from && to),
      staleTime: Infinity,
      retry: false,
    })),
  });
  return indexes.map((index) => {
    const result = results[index];
    if (!result) throw new Error('Missing route leg subscription');
    return result;
  });
}

/** One route through several points in order (2–25), e.g. a whole day. */
export function useRouteThrough(points: Coordinate[], mode: RouteMode, enabled = true) {
  const { plan } = useRepositories();
  return useQuery({
    queryKey: planKeys.route(mode, points.map(pointKey).join('|')),
    queryFn: ({ signal }) => plan.route(points, mode, signal),
    enabled: enabled && points.length >= 2 && points.length <= 25,
    staleTime: Infinity,
    retry: false,
  });
}

/** A Plan write that resolves to the version it produced, so several can run back to back. */
export type PlanStep = (version: number) => Promise<number>;

/**
 * Runs Plan writes one after another, each on the version the previous one produced, then reads
 * the Plan again. Used for list-wide changes such as renaming or removing a whole packing list.
 */
export function usePlanSteps(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (steps: PlanStep[]) => {
      const current = queryClient.getQueryData<Plan>(planKeys.plan(tripId));
      if (!current) throw new Error('Plan not loaded');
      let version = current.plan_version;
      for (const step of steps) version = await step(version);
    },
    onError: (error) => {
      if (isVersionConflict(error)) queryClient.setQueryData(planKeys.writeConflict(tripId), true);
    },
    onSettled: () => refreshPlanAndTrip(queryClient, tripId),
  });
}

/**
 * Creates (`id` null) or edits a dress code. A new reference image is uploaded first and then
 * attached by the same versioned write; `removeImage` detaches the current one.
 */
export function useSaveDressCode(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(
    tripId,
    async (
      version,
      input: { id: string | null; dress: DressCodeInput; image: File | null; removeImage: boolean },
    ) => {
      const referenceImageId = input.image
        ? await plan.uploadDressCodeImage(tripId, input.image)
        : input.removeImage
          ? null
          : undefined;
      const dress =
        referenceImageId === undefined ? input.dress : { ...input.dress, referenceImageId };
      return input.id
        ? plan.updateDressCode(tripId, version, input.id, dress)
        : plan.createDressCode(tripId, version, dress);
    },
  );
}

export function useDeleteDressCode(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, dressCodeId: string) =>
    plan.deleteDressCode(tripId, version, dressCodeId),
  );
}

/** The private reference image of a dress code; read again only when that dress code changes. */
export function useDressCodeImage(
  tripId: string,
  dressCode: { id: string; plan_version: number; reference_image_available?: boolean },
) {
  const { plan } = useRepositories();
  return useQuery({
    queryKey: planKeys.dressImage(tripId, dressCode.id, dressCode.plan_version),
    queryFn: ({ signal }) => plan.dressCodeImage(tripId, dressCode.id, signal),
    enabled: dressCode.reference_image_available === true,
    staleTime: Infinity,
    retry: false,
  });
}

/** Asks for a fresh preview of packing or dress code suggestions; the Plan does not change. */
export function usePreviewSuggestions(tripId: string) {
  const { plan } = useRepositories();
  return useMutation({
    mutationFn: (input: { kind: SuggestionKind; date: string | null }) =>
      plan.suggest(tripId, input),
  });
}

export function useApplySuggestions(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, input: { id: string; itemIds: string[] }) =>
    plan.applySuggestions(tripId, version, input.id, input.itemIds),
  );
}

export function useIgnoreSuggestions(tripId: string) {
  const { plan } = useRepositories();
  return useMutation({
    mutationFn: (suggestionsId: string) => plan.ignoreSuggestions(tripId, suggestionsId),
  });
}
