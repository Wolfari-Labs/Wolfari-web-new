import {
  type QueryClient,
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
  conflicts: (tripId: string, version?: number) => ['plan-conflicts', tripId, version] as const,
  search: (tripId: string, q: string, near?: Stop['coordinate']) =>
    ['places', tripId, 'search', q, near?.latitude ?? null, near?.longitude ?? null] as const,
  explore: (tripId: string, category: ExploreCategory, frame: string | null, q: string) =>
    ['places', tripId, 'explore', category, frame, q, EXPLORE_LIMIT] as const,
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
export function usePlanConflicts(tripId: string, version?: number) {
  const { plan } = useRepositories();
  const queryClient = useQueryClient();
  const result = useQuery({
    queryKey: planKeys.conflicts(tripId, version),
    queryFn: async ({ signal }) => {
      // An error without cached data is immediately stale in TanStack Query. Cache the
      // unavailable state briefly so each panel does not call a failing service in turn.
      const data = await plan.conflicts(tripId, signal).catch((error: unknown) => {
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

// PATCH accepts position and date together, keeping a cross-day move atomic.
export function useMoveActivityToDay(tripId: string) {
  return useUpdateActivity(tripId);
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

export function usePlaceSearch(
  tripId: string,
  q: string,
  near?: Stop['coordinate'],
  { keepPrevious = false }: { keepPrevious?: boolean } = {},
) {
  const { plan } = useRepositories();
  const term = q.trim();
  const query = useQuery({
    queryKey: planKeys.search(tripId, term, near),
    queryFn: ({ signal }) =>
      plan.searchPlacePage(tripId, { q: term, near: near ?? undefined }, signal),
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

/**
 * The catalogue photo of a trip stop. Stops picked from the Wolfari catalogue keep the place's key
 * as `provider_place_id`, which is the `id` of the same place in search results, so a search by
 * its name finds the photo. Manual and other-provider stops have none.
 */
export function useStopPhoto(tripId: string, stop: Stop) {
  const { provider, provider_place_id: key, name } = stop.location;
  const catalogue = provider === 'WOLFARI' && Boolean(key);
  const search = usePlaceSearch(tripId, catalogue ? name : '', stop.coordinate);
  return search.data?.find((place) => place.id === key)?.hero_image ?? null;
}

/** Query only the accepted viewport. Panning alone does not change this key. */
export function useExplorePlaces(
  tripId: string,
  bbox: BBox | null,
  category: ExploreCategory,
  enabled: boolean,
  q = '',
) {
  const { plan } = useRepositories();
  const frame = serializedFrame(bbox);
  const term = q.trim();
  const valid = enabled && Boolean(tripId && frame) && (term.length === 0 || term.length >= 2);
  const result = useQuery({
    queryKey: planKeys.explore(tripId, category, frame, term),
    queryFn: ({ signal }) => {
      if (!bbox || !frame) throw new Error('No valid map frame');
      return plan.explorePlaces(tripId, { bbox, category, ...(term ? { q: term } : {}) }, signal);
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
