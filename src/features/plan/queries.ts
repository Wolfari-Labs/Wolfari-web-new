import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { isApiError } from '@/lib/api/client';
import type { Stop } from './itinerary-model';
import type { BBox, ExploreCategory, NewActivity, Plan } from './plan-repository';

export const planKeys = {
  plan: (tripId: string) => ['plan', tripId] as const,
  // Under the plan key, so every Plan write (which refreshes the plan) also re-checks conflicts.
  conflicts: (tripId: string) => ['plan', tripId, 'conflicts'] as const,
  search: (tripId: string, q: string) => ['plan', tripId, 'search', q] as const,
  leg: (from: string, to: string) => ['route', from, to] as const,
};

export function usePlan(tripId: string, enabled = true) {
  const { plan } = useRepositories();
  return useQuery({
    queryKey: planKeys.plan(tripId),
    queryFn: ({ signal }) => plan.get(tripId, signal),
    enabled: enabled && Boolean(tripId),
  });
}

/** Schedule conflicts for the current Plan; re-read whenever the plan is. */
export function usePlanConflicts(tripId: string, enabled = true) {
  const { plan } = useRepositories();
  return useQuery({
    queryKey: planKeys.conflicts(tripId),
    queryFn: ({ signal }) => plan.conflicts(tripId, signal),
    enabled: enabled && Boolean(tripId),
    staleTime: 60_000,
  });
}

/**
 * Runs a Plan write against the version on screen. Whatever the outcome, the Plan is read again:
 * the server is the only source of truth, and a 409 means someone else saved in between.
 */
function usePlanWrite<Input>(
  tripId: string,
  run: (version: number, input: Input) => Promise<unknown>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => {
      const current = queryClient.getQueryData<Plan>(planKeys.plan(tripId));
      if (!current) throw new Error('Plan not loaded');
      return run(current.plan_version, input);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: planKeys.plan(tripId) }),
  });
}

export const isVersionConflict = (error: unknown) => isApiError(error, 'VERSION_CONFLICT');

export function useCreateActivity(tripId: string) {
  const { plan } = useRepositories();
  return usePlanWrite(tripId, (version, input: NewActivity) =>
    plan.createActivity(tripId, version, input),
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

export function usePlaceSearch(tripId: string, q: string, near?: Stop['coordinate']) {
  const { plan } = useRepositories();
  return useQuery({
    queryKey: planKeys.search(tripId, q),
    queryFn: ({ signal }) => plan.searchPlaces(tripId, { q, near: near ?? undefined }, signal),
    enabled: q.trim().length >= 2,
    staleTime: 5 * 60_000,
    retry: false,
  });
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

const pointKey = (point: NonNullable<Stop['coordinate']>) =>
  `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`;

/** Driving legs between consecutive stops; a leg is undefined while loading or without coordinates. */
export function useRouteLegs(stops: Stop[]) {
  const { plan } = useRepositories();
  const pairs = stops
    .slice(1)
    .map((stop, index) => [stops[index]?.coordinate ?? null, stop.coordinate] as const);
  return useQueries({
    queries: pairs.map(([from, to]) => ({
      queryKey: planKeys.leg(from ? pointKey(from) : '-', to ? pointKey(to) : '-'),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        from && to ? plan.route(from, to, signal) : Promise.resolve(null),
      enabled: Boolean(from && to),
      staleTime: Infinity,
      retry: false,
    })),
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
    onSettled: () => queryClient.invalidateQueries({ queryKey: planKeys.plan(tripId) }),
  });
}
