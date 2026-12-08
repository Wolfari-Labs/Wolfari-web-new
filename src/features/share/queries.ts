import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRepositories, type Repositories } from '@/app/repositories';
import { createLocalShareRepository, type ShareRepository } from './share-repository';

/** Set-ups without a share source (older tests) get an in-memory one over their own data. */
const fallbacks = new WeakMap<Repositories, ShareRepository>();
function useShareRepository() {
  const repositories = useRepositories();
  if (repositories.share) return repositories.share;
  let local = fallbacks.get(repositories);
  if (!local) {
    local = createLocalShareRepository(repositories);
    fallbacks.set(repositories, local);
  }
  return local;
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
