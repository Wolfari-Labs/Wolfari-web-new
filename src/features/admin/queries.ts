import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import type { AdminRepository, ProviderId, UserStatus } from './admin-repository';
import { createMockAdminRepository } from './admin-repository.mock';

/** Set-ups without an admin source (older tests) get an in-memory one. */
let fallback: AdminRepository | null = null;
function useAdminRepository() {
  return useRepositories().admin ?? (fallback ??= createMockAdminRepository());
}

const all = ['admin'] as const;
export const adminKeys = {
  all,
  overview: () => [...all, 'overview'] as const,
  users: (query: string) => [...all, 'users', query] as const,
  providers: () => [...all, 'providers'] as const,
  jobs: () => [...all, 'jobs'] as const,
  audit: () => [...all, 'audit'] as const,
};

export function useAdminOverview() {
  const admin = useAdminRepository();
  return useQuery({ queryKey: adminKeys.overview(), queryFn: () => admin.overview() });
}

export function useAdminUsers(query: string) {
  const admin = useAdminRepository();
  return useQuery({
    queryKey: adminKeys.users(query),
    queryFn: () => admin.users(query),
    placeholderData: (previous) => previous,
  });
}

export function useAdminProviders() {
  const admin = useAdminRepository();
  return useQuery({ queryKey: adminKeys.providers(), queryFn: () => admin.providers() });
}

export function useAdminJobs() {
  const admin = useAdminRepository();
  return useQuery({ queryKey: adminKeys.jobs(), queryFn: () => admin.jobs() });
}

export function useAdminAudit() {
  const admin = useAdminRepository();
  return useQuery({ queryKey: adminKeys.audit(), queryFn: () => admin.audit() });
}

/** Every console change can move the overview and the audit log, so all of it is refreshed. */
export function useAdminWrites() {
  const admin = useAdminRepository();
  const queryClient = useQueryClient();
  const onSettled = () => queryClient.invalidateQueries({ queryKey: adminKeys.all });
  return {
    userStatus: useMutation({
      mutationFn: ({ id, status }: { id: string; status: UserStatus }) =>
        admin.setUserStatus(id, status),
      onSettled,
    }),
    provider: useMutation({
      mutationFn: ({ id, enabled }: { id: ProviderId; enabled: boolean }) =>
        admin.setProviderEnabled(id, enabled),
      onSettled,
    }),
    retry: useMutation({ mutationFn: (id: string) => admin.retryJob(id), onSettled }),
  };
}
