import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { tripKeys } from '@/features/trips/queries';
import type { Trip } from '@/features/trips/trips-repository';
import type { CrewRepository, InvitationKey, InviteInput } from './crew-repository';

export const crewKeys = {
  invitations: (tripId: string) => [...tripKeys.detail(tripId), 'invitations'] as const,
  policy: (tripId: string) => [...tripKeys.detail(tripId), 'policy'] as const,
  preview: (key: InvitationKey) => ['invitation-preview', key] as const,
  /** Under the trips key, so answering any invitation refreshes this list too. */
  mine: () => [...tripKeys.all, 'my-invitations'] as const,
};

export function useMyInvitations() {
  const { crew } = useRepositories();
  return useQuery({
    queryKey: crewKeys.mine(),
    queryFn: ({ signal }) => crew.mine(signal),
    retry: false,
  });
}

export function useInvitations(tripId: string, enabled: boolean) {
  const { crew } = useRepositories();
  return useQuery({
    queryKey: crewKeys.invitations(tripId),
    queryFn: ({ signal }) => crew.invitations(tripId, signal),
    enabled,
    retry: false,
  });
}

export function useCreateInvitation(tripId: string) {
  return useCrewWrite(tripId, (repo, revision, input: InviteInput) =>
    repo.invite(tripId, revision, input),
  );
}

export function usePolicy(tripId: string, enabled: boolean) {
  const { crew } = useRepositories();
  return useQuery({
    queryKey: crewKeys.policy(tripId),
    queryFn: ({ signal }) => crew.policy(tripId, signal),
    enabled,
    retry: false,
  });
}

/**
 * A crew write against the membership revision on screen. Afterwards the trip, its members,
 * invitations and policy are all read again: roles and access only ever come from the server.
 */
export function useCrewWrite<Input, Result = void>(
  tripId: string,
  run: (repository: CrewRepository, revision: number, input: Input) => Promise<Result>,
  options?: { leavesTrip: boolean },
) {
  const { crew } = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => {
      const trip = queryClient.getQueryData<Trip>(tripKeys.detail(tripId));
      if (!trip) throw new Error('Trip not loaded');
      return run(crew, trip.membership_revision, input);
    },
    onSettled: (_data, error) => {
      if (!error && options?.leavesTrip) {
        // The departing member can no longer read this workspace. A 404 during the
        // refetch would unmount the row before its success handler can navigate.
        return queryClient.invalidateQueries({ queryKey: tripKeys.all, refetchType: 'none' });
      }
      return queryClient.invalidateQueries({ queryKey: tripKeys.detail(tripId) });
    },
  });
}

export function useInvitationPreview(key: InvitationKey | null) {
  const { crew } = useRepositories();
  return useQuery({
    queryKey: crewKeys.preview(key ?? { code: '' }),
    queryFn: () => crew.preview(key ?? { code: '' }),
    enabled: key !== null,
    retry: false,
  });
}

export function useAnswerInvitation() {
  const { crew } = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, accept }: { key: InvitationKey; accept: boolean }) => {
      if (accept) return crew.accept(key);
      await crew.decline(key);
      return null;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: tripKeys.all }),
  });
}
