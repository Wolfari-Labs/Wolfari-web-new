import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { isApiError } from '@/lib/api/client';
import type {
  PriceWatch,
  PriceWatchPatch,
  PriceWatchRepository,
  PriceWatchWrite,
  WatchCommand,
  WatchPage,
} from './price-watch-repository';

export const priceWatchKeys = {
  all: ['price-watch'] as const,
  capabilities: ['price-watch', 'capabilities'] as const,
  trip: (tripId: string) => ['price-watch', 'trip', tripId] as const,
  /** Observations belong to the watch's current query group; a new route starts a new history. */
  observations: (watchId: string, groupId?: string) =>
    groupId
      ? (['price-watch', 'observations', watchId, groupId] as const)
      : (['price-watch', 'observations', watchId] as const),
};

export function usePriceWatchRepository(): PriceWatchRepository {
  const { priceWatch } = useRepositories();
  if (!priceWatch) throw new Error('Repositories.priceWatch is not provided');
  return priceWatch;
}

/** What the configured fare source compares. It changes only with deployment settings. */
export function useCapabilities() {
  const repository = usePriceWatchRepository();
  return useQuery({
    queryKey: priceWatchKeys.capabilities,
    queryFn: ({ signal }) => repository.capabilities(signal),
    staleTime: 5 * 60_000,
  });
}

export function useWatches(tripId: string) {
  const repository = usePriceWatchRepository();
  return useInfiniteQuery({
    queryKey: priceWatchKeys.trip(tripId),
    queryFn: ({ pageParam, signal }) => repository.list(tripId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    enabled: Boolean(tripId),
  });
}

/** One read per watch; the card and the history panel share it. Newest observations first. */
export function useObservations(watch: PriceWatch) {
  const repository = usePriceWatchRepository();
  return useInfiniteQuery({
    queryKey: priceWatchKeys.observations(watch.id, watch.query_group_id),
    queryFn: ({ pageParam, signal }) => repository.observations(watch.id, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

/** Puts the saved watch in the list at once, then reads the list and its history again. */
function useWatchWrite<Input>(
  tripId: string,
  run: (repository: PriceWatchRepository, input: Input) => Promise<PriceWatch>,
) {
  const repository = usePriceWatchRepository();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => run(repository, input),
    onSuccess: (saved) => {
      queryClient.setQueryData<InfiniteData<WatchPage, string | null>>(
        priceWatchKeys.trip(tripId),
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.map((item) => (item.id === saved.id ? saved : item)),
            })),
          },
      );
      void queryClient.invalidateQueries({ queryKey: priceWatchKeys.observations(saved.id) });
    },
    onError: (error) => {
      // Someone else changed it, or it moved on (stopped, expired): show the current state.
      if (isApiError(error) && error.status === 409)
        void queryClient.invalidateQueries({ queryKey: priceWatchKeys.all });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: priceWatchKeys.trip(tripId) }),
  });
}

export const useCreateWatch = (tripId: string) =>
  useWatchWrite(tripId, (repository, input: { body: PriceWatchWrite; key: string }) =>
    repository.create(tripId, input.body, input.key),
  );

export const useUpdateWatch = (tripId: string) =>
  useWatchWrite(
    tripId,
    (repository, input: { watch: PriceWatch; patch: Omit<PriceWatchPatch, 'expected_version'> }) =>
      repository.update(input.watch, input.patch),
  );

export const useWatchCommand = (tripId: string) =>
  useWatchWrite(tripId, (repository, input: { watch: PriceWatch; command: WatchCommand }) =>
    repository.command(input.watch, input.command),
  );
