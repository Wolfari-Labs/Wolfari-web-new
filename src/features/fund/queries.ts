import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import type { Fund, FundRepository } from './fund-repository';

export const fundKeys = {
  fund: (tripId: string) => ['fund', tripId] as const,
  part: (tripId: string, part: string) => ['fund', tripId, part] as const,
  banks: ['finance', 'banks'] as const,
};

export function useFund(tripId: string, enabled = true) {
  const { fund } = useRepositories();
  return useQuery({
    queryKey: fundKeys.fund(tripId),
    queryFn: ({ signal }) => fund.get(tripId, signal),
    enabled: enabled && Boolean(tripId),
  });
}

/** One read per Fund collection, each loading and failing on its own. */
function useFundPart<T>(
  tripId: string,
  fundId: string | undefined,
  part: string,
  read: (repository: FundRepository, fundId: string, signal: AbortSignal) => Promise<T>,
) {
  const { fund } = useRepositories();
  return useQuery({
    queryKey: [...fundKeys.part(tripId, part), fundId],
    queryFn: ({ signal }) => read(fund, fundId ?? '', signal),
    enabled: Boolean(fundId),
  });
}

export const useExpenses = (tripId: string, fundId?: string) =>
  useFundPart(tripId, fundId, 'expenses', (repo, id, signal) => repo.expenses(id, signal));
export const useRequests = (tripId: string, fundId?: string) =>
  useFundPart(tripId, fundId, 'requests', (repo, id, signal) => repo.requests(id, signal));
export const useLedger = (tripId: string, fundId?: string) =>
  useFundPart(tripId, fundId, 'ledger', (repo, id, signal) => repo.ledger(id, signal));
export const useDestinations = (tripId: string, fundId?: string) =>
  useFundPart(tripId, fundId, 'destinations', (repo, id, signal) => repo.destinations(id, signal));

export function useBanks(enabled: boolean) {
  const { fund } = useRepositories();
  return useQuery({
    queryKey: fundKeys.banks,
    queryFn: ({ signal }) => fund.banks(signal),
    enabled,
    staleTime: 24 * 60 * 60_000,
  });
}

/**
 * Runs a Finance write against the Fund version on screen, then reads the Fund and all of its
 * collections again whatever happened: balances only ever come from the server.
 */
export function useFundWrite<Input>(
  tripId: string,
  run: (repository: FundRepository, fund: Fund, input: Input) => Promise<void>,
) {
  const { fund } = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => {
      const current = queryClient.getQueryData<Fund | null>(fundKeys.fund(tripId));
      if (!current) throw new Error('Fund not loaded');
      return run(fund, current, input);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: fundKeys.fund(tripId) }),
  });
}

export function useEnableFund(tripId: string) {
  const { fund } = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Parameters<FundRepository['enable']>[1]) => fund.enable(tripId, input),
    onSettled: () => queryClient.invalidateQueries({ queryKey: fundKeys.fund(tripId) }),
  });
}
