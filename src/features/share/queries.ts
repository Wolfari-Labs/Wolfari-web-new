import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import type { ShareRepository } from './share-repository';

function useShareRepository(): ShareRepository {
  const { share } = useRepositories();
  if (!share) throw new Error('Repositories.share is not provided');
  return share;
}

export const shareKeys = {
  link: (tripId: string) => ['share', 'trip', tripId] as const,
  view: (shareId: string) => ['share', 'view', shareId] as const,
};

export function useShareLink(tripId: string) {
  const share = useShareRepository();
  return useQuery({ queryKey: shareKeys.link(tripId), queryFn: () => share.current(tripId) });
}

export function useShareWrites(tripId: string) {
  const share = useShareRepository();
  const queryClient = useQueryClient();
  const onSettled = () => queryClient.invalidateQueries({ queryKey: ['share'] });
  return {
    publish: useMutation({ mutationFn: () => share.publish(tripId), onSettled }),
    revoke: useMutation({ mutationFn: () => share.revoke(tripId), onSettled }),
  };
}

export function useSharedTrip(shareId: string) {
  const share = useShareRepository();
  return useQuery({
    queryKey: shareKeys.view(shareId),
    queryFn: () => share.view(shareId),
    retry: false,
  });
}
