import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import type { CreateTripInput } from './trips-repository';

export const tripKeys = {
  all: ['trips'] as const,
  list: () => [...tripKeys.all, 'list'] as const,
  detail: (tripId: string) => [...tripKeys.all, 'detail', tripId] as const,
};

export function useTripList() {
  const { trips } = useRepositories();
  return useInfiniteQuery({
    queryKey: tripKeys.list(),
    queryFn: ({ pageParam, signal }) =>
      trips.list({ ...(pageParam ? { cursor: pageParam } : {}), signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
}

export function useTrip(tripId: string) {
  const { trips } = useRepositories();
  return useQuery({
    queryKey: tripKeys.detail(tripId),
    queryFn: ({ signal }) => trips.get(tripId, signal),
  });
}

export function useCreateTrip() {
  const { trips } = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTripInput) => trips.create(input),
    onSuccess: (trip) => {
      queryClient.setQueryData(tripKeys.detail(trip.id), trip);
      void queryClient.invalidateQueries({ queryKey: tripKeys.list() });
    },
  });
}
