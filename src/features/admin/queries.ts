import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import type {
  AdminRepository,
  AuditFilter,
  SupportScope,
  TripFilter,
  Page,
  UserActionInput,
  UserFilter,
} from './admin-repository';

function useAdminRepository(): AdminRepository {
  const { admin } = useRepositories();
  if (!admin) throw new Error('Repositories.admin is not provided');
  return admin;
}

const all = ['admin'] as const;
export const adminKeys = {
  all,
  overview: () => [...all, 'overview'] as const,
  users: (filter: UserFilter) => [...all, 'users', filter] as const,
  user: (id: string) => [...all, 'user', id] as const,
  impact: (id: string) => [...all, 'impact', id] as const,
  trips: (filter: TripFilter) => [...all, 'trips', filter] as const,
  trip: (id: string) => [...all, 'trip', id] as const,
  audit: (filter: AuditFilter) => [...all, 'audit', filter] as const,
};
const paging = {
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (last: Page<unknown>) => last.next_cursor ?? undefined,
  placeholderData: keepPreviousData,
};

export function useAdminOverview() {
  const admin = useAdminRepository();
  return useQuery({
    queryKey: adminKeys.overview(),
    queryFn: ({ signal }) => admin.overview(signal),
  });
}

export function useAdminUsers(filter: UserFilter) {
  const admin = useAdminRepository();
  return useInfiniteQuery({
    queryKey: adminKeys.users(filter),
    queryFn: ({ pageParam, signal }) => admin.users(filter, pageParam, signal),
    ...paging,
  });
}

export function useAdminUser(id: string) {
  const admin = useAdminRepository();
  return useQuery({
    queryKey: adminKeys.user(id),
    queryFn: ({ signal }) => admin.user(id, signal),
  });
}

export function useAccountImpact(id: string, enabled: boolean) {
  const admin = useAdminRepository();
  return useQuery({
    queryKey: adminKeys.impact(id),
    queryFn: ({ signal }) => admin.impact(id, signal),
    enabled,
    // Asked right before a decision, so always fresh.
    staleTime: 0,
  });
}

export function useAdminTrips(filter: TripFilter) {
  const admin = useAdminRepository();
  return useInfiniteQuery({
    queryKey: adminKeys.trips(filter),
    queryFn: ({ pageParam, signal }) => admin.trips(filter, pageParam, signal),
    ...paging,
  });
}

export function useAdminTrip(id: string) {
  const admin = useAdminRepository();
  return useQuery({
    queryKey: adminKeys.trip(id),
    queryFn: ({ signal }) => admin.trip(id, signal),
  });
}

/** Not a query: a refetch would open the data, and write to the log, again. */
export function useSupportView(tripId: string) {
  const admin = useAdminRepository();
  const queryClient = useQueryClient();
  return useMutation({
    gcTime: 0,
    mutationFn: ({ scope, reason }: { scope: SupportScope; reason: string }) =>
      admin.supportView(tripId, scope, reason),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...all, 'audit'] }),
  });
}

export function useAdminAudit(filter: AuditFilter) {
  const admin = useAdminRepository();
  return useInfiniteQuery({
    queryKey: adminKeys.audit(filter),
    queryFn: ({ pageParam, signal }) => admin.audit(filter, pageParam, signal),
    ...paging,
  });
}

/** Never optimistic. Success or not, everything the console shows is read again. */
export function useAdminUserAction() {
  const admin = useAdminRepository();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UserActionInput) => admin.act(input),
    onSettled: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  });
}
