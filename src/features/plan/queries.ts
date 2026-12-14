import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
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
  search: (tripId: string, q: string) => ['plan', tripId, 'search', q] as const,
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
    onSettled: () => queryClient.invalidateQueries({ queryKey: planKeys.plan(tripId) }),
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
  return usePlanWrite(tripId, (version, input: { id: string; change: ActivityChange }) =>
    plan.updateActivity(tripId, version, input.id, input.change),
  );
}

/** Saves a new whole-Plan order (every activity id). */
export function useReorderActivities(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, activityIds: string[]) =>
    plan.reorderActivities(tripId, version, activityIds),
  );
}

/**
 * Moves an activity to another day, then (for a day-only one dropped between others) saves the new
 * order against the version the first write returned.
 */
export function useMoveActivityToDay(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(
    tripId,
    async (version, input: { id: string; change: ActivityChange; order?: string[] }) => {
      const moved = await plan.updateActivity(tripId, version, input.id, input.change);
      if (input.order) await plan.reorderActivities(tripId, moved.plan_version, input.order);
      return moved;
    },
  );
}

export function useDeleteActivity(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, activityId: string) =>
    plan.deleteActivity(tripId, version, activityId),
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

export function useRemoveLocation(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, locationId: string) =>
    plan.removeLocation(tripId, version, locationId),
  );
}

/** Saves a new route order (every selected location id, once). */
export function useReorderLocations(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, locationIds: string[]) =>
    plan.reorderLocations(tripId, version, locationIds),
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
  return useQuery({
    queryKey: planKeys.search(tripId, q),
    queryFn: ({ signal }) => plan.searchPlaces(tripId, { q, near: near ?? undefined }, signal),
    enabled: q.trim().length >= 2,
    staleTime: 5 * 60_000,
    retry: false,
    // Typing ahead: keep the last list on screen while the next one loads.
    placeholderData: keepPrevious ? keepPreviousData : undefined,
  });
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

/** Catalogue places in a map frame; frames are rounded so small drags reuse the cache. */
export function useExplorePlaces(
  tripId: string,
  bbox: BBox | null,
  category: ExploreCategory,
  enabled: boolean,
) {
  const { plan } = useRepositories();
  const rounded = bbox?.map((value) => Math.round(value * 100) / 100) as BBox | undefined;
  return useQuery({
    queryKey: ['plan', tripId, 'explore', category, rounded?.join(',') ?? '-'] as const,
    queryFn: ({ signal }) => {
      // Only runs when enabled, which requires a frame.
      if (!rounded) throw new Error('No map frame');
      return plan.explorePlaces(tripId, { bbox: rounded, category }, signal);
    },
    enabled: enabled && Boolean(rounded),
    staleTime: 10 * 60_000,
    // Keep the last frame's ideas on screen while a pan loads, but never another category's.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[3] === category ? previous : undefined,
    retry: false,
  });
}

const pointKey = (point: Coordinate) =>
  `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`;

/**
 * Legs between consecutive stops for one way of travelling; a leg is undefined while loading or
 * without coordinates.
 */
export function useRouteLegs(stops: Stop[], mode: RouteMode = 'DRIVING') {
  const { plan } = useRepositories();
  const pairs = stops
    .slice(1)
    .map((stop, index) => [stops[index]?.coordinate ?? null, stop.coordinate] as const);
  return useQueries({
    queries: pairs.map(([from, to]) => ({
      queryKey: planKeys.route(mode, from && to ? `${pointKey(from)}|${pointKey(to)}` : '-'),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        from && to ? plan.route([from, to], mode, signal) : Promise.resolve(null),
      enabled: Boolean(from && to),
      staleTime: Infinity,
      retry: false,
    })),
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
    onSettled: () => queryClient.invalidateQueries({ queryKey: planKeys.plan(tripId) }),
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
