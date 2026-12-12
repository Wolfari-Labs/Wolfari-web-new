import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isApiError, newIdempotencyKey } from '@/lib/api/client';
import type { Command, DresscodeRepository } from './dresscode-types';

export const dresscodeKeys = {
  trip: (tripId: string) => ['dresscode', tripId] as const,
  state: (tripId: string, userId: string) => ['dresscode', tripId, userId] as const,
};

export function useDresscode(
  repository: DresscodeRepository | undefined,
  tripId: string,
  userId: string,
) {
  return useQuery({
    queryKey: dresscodeKeys.state(tripId, userId),
    queryFn: ({ signal }) => {
      if (!repository) throw new Error('Dresscode repository unavailable');
      return repository.get(tripId, signal);
    },
    enabled: Boolean(repository && tripId && userId),
    refetchOnWindowFocus: true,
    refetchInterval: (query) =>
      query.state.data?.proposals.some(
        (p) =>
          p.rounds.some((r) => r.status === 'OPEN') ||
          (p.replacement_vote?.deadline_at &&
            !p.replacement_vote.deadline_reached &&
            !['CONFIRMED', 'CANCELLED'].includes(p.status)),
      )
        ? 10_000
        : false,
    retry: false,
  });
}

type Pending = { command: Command; version: number; requestId: string };

export function useDresscodeCommands(repository: DresscodeRepository, tripId: string) {
  const queryClient = useQueryClient();
  const unresolved = useRef<Pending | null>(null);
  const [unknown, setUnknown] = useState(false);
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: dresscodeKeys.trip(tripId) }),
      queryClient.invalidateQueries({ queryKey: ['plan', tripId] }),
    ]);
  };
  const mutation = useMutation({
    mutationFn: (pending: Pending) =>
      repository.execute(tripId, pending.version, pending.command, pending.requestId),
    onSuccess: async () => {
      unresolved.current = null;
      setUnknown(false);
      await refresh();
    },
    onError: async (error, pending) => {
      if (!isApiError(error) || error.status === 0 || error.status >= 500) {
        unresolved.current = pending;
        setUnknown(true);
      } else {
        unresolved.current = null;
        setUnknown(false);
      }
      await refresh();
    },
  });
  return {
    ...mutation,
    unknown,
    refresh,
    execute(command: Command, version: number) {
      if (unresolved.current) return Promise.reject(new Error('Unresolved command'));
      return mutation.mutateAsync({ command, version, requestId: newIdempotencyKey() });
    },
    retry() {
      return unresolved.current ? mutation.mutateAsync(unresolved.current) : Promise.resolve(null);
    },
  };
}
