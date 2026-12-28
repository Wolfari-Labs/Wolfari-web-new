import { useEffect, useRef } from 'react';
import {
  useInfiniteQuery,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { isApiError } from '@/lib/api/client';
import type { Contribution, Fund, FundRepository } from './fund-repository';
import { isTerminalPayment } from './advanced-model';

export const fundKeys = {
  fund: (tripId: string) => ['fund', tripId] as const,
  part: (tripId: string, part: string) => ['fund', tripId, part] as const,
  banks: ['finance', 'banks'] as const,
  /** Outside the Fund prefix: a settled attempt refreshes the Fund, not itself again. */
  payment: (attemptId: string) => ['fund-payment', attemptId] as const,
  receipt: (expenseId: string, version: number) => ['fund-receipt', expenseId, version] as const,
  evidence: (contributionId: string, version: number) =>
    ['fund-evidence', contributionId, version] as const,
};

export interface Loadable {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  data?: unknown;
  refetch: () => unknown;
}
/** Nothing to show at all. A failed background read keeps what was read before on screen. */
export const failedToLoad = (query: Pick<Loadable, 'isError' | 'data'>) =>
  query.isError && query.data === undefined;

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
  enabled = true,
) {
  const { fund } = useRepositories();
  return useQuery({
    queryKey: [...fundKeys.part(tripId, part), fundId],
    queryFn: ({ signal }) => read(fund, fundId ?? '', signal),
    enabled: enabled && Boolean(fundId),
  });
}

export const useExpenses = (tripId: string, fundId?: string) =>
  useFundPart(tripId, fundId, 'expenses', (repo, id, signal) => repo.expenses(id, signal));
export const useRequests = (tripId: string, fundId?: string) =>
  useFundPart(tripId, fundId, 'requests', (repo, id, signal) => repo.requests(id, signal));
export const useLedger = (tripId: string, fundId?: string) =>
  useFundPart(tripId, fundId, 'ledger', (repo, id, signal) => repo.ledger(id, signal));
/**
 * The Fund's history, a page at a time. Under the Fund's key, so every write that refreshes the
 * Fund refreshes it too.
 */
export function useFundHistory(tripId: string, fundId: string | undefined) {
  const { fund } = useRepositories();
  return useInfiniteQuery({
    queryKey: [...fundKeys.part(tripId, 'history'), fundId],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => fund.history(fundId ?? '', pageParam, signal),
    getNextPageParam: (page) => page.nextCursor,
    enabled: Boolean(fundId),
  });
}
export const useDestinations = (tripId: string, fundId?: string) =>
  useFundPart(tripId, fundId, 'destinations', (repo, id, signal) => repo.destinations(id, signal));
export const useRefunds = (tripId: string, fundId?: string) =>
  useFundPart(tripId, fundId, 'refunds', (repo, id, signal) => repo.refunds(id, signal));
export const useClosures = (tripId: string, fundId?: string) =>
  useFundPart(tripId, fundId, 'closures', (repo, id, signal) => repo.closures(id, signal));
export const useClosureReadiness = (tripId: string, fundId?: string) =>
  useFundPart(tripId, fundId, 'closure-readiness', (repo, id, signal) =>
    repo.closureReadiness(id, signal),
  );
export const useNotes = (tripId: string, fundId?: string) =>
  useFundPart(tripId, fundId, 'notes', (repo, id, signal) => repo.notes(id, signal));
export const useHandovers = (tripId: string, fundId?: string) =>
  useFundPart(tripId, fundId, 'handovers', (repo, id, signal) => repo.handovers(id, signal));
/** Owner or Holder only; others are refused by the server. */
export const usePaymentExceptions = (
  tripId: string,
  fundId: string | undefined,
  allowed: boolean,
) =>
  useFundPart(
    tripId,
    fundId,
    'payment-exceptions',
    (repo, id, signal) => repo.paymentExceptions(id, signal),
    allowed,
  );
export const useBankTransfers = (tripId: string, fundId: string | undefined, allowed: boolean) =>
  useFundPart(
    tripId,
    fundId,
    'bank-transfers',
    (repo, id, signal) => repo.bankTransfers(id, signal),
    allowed,
  );

const LIVE_EVERY_MS = 5000;

/**
 * Keeps the Fund page up to date with what others do: while the page is on screen it reads the Fund
 * and the hand-overs every few seconds (and the closure being signed), at once when the reader comes
 * back to the tab, and never in a hidden tab. Only when one of those changed is the rest read again.
 */
export function useFundLive(tripId: string) {
  const { fund } = useRepositories();
  const queryClient = useQueryClient();
  const live = {
    staleTime: 0,
    refetchInterval: LIVE_EVERY_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
  } as const;
  const { data: current } = useQuery({
    queryKey: fundKeys.fund(tripId),
    queryFn: ({ signal }) => fund.get(tripId, signal),
    enabled: Boolean(tripId),
    ...live,
  });
  const fundId = current?.id;
  const { data: handovers } = useQuery({
    queryKey: [...fundKeys.part(tripId, 'handovers'), fundId],
    queryFn: ({ signal }) => fund.handovers(fundId ?? '', signal),
    enabled: Boolean(fundId),
    ...live,
  });
  // Members sign a closure without the Finance version moving.
  useQuery({
    queryKey: [...fundKeys.part(tripId, 'closures'), fundId],
    queryFn: ({ signal }) => fund.closures(fundId ?? '', signal),
    enabled: current?.status === 'CLOSING',
    ...live,
  });

  const mark =
    current &&
    [current.id, current.finance_version, current.holder_user_id, current.status].join('|');
  const steps = handovers?.map((row) => [row.id, row.version, row.snapshot_stale].join()).join('|');
  // One's own write reads everything again when it ends; joining in before that would cut it short.
  const writing = useIsMutating({ mutationKey: fundKeys.fund(tripId) }) > 0;
  const last = useRef<{ mark?: string | null; steps?: string }>({});
  useEffect(() => {
    if (!mark || writing) return;
    const before = last.current;
    last.current = { mark, steps: steps ?? before.steps };
    const moved =
      before.mark !== mark || (before.steps !== undefined && before.steps !== last.current.steps);
    if (!moved) return;
    void queryClient.invalidateQueries({
      queryKey: fundKeys.fund(tripId),
      // The Fund itself was just read, and so are the hand-overs unless it is the Fund that moved.
      // A part still on its first read is left alone when the page opens.
      predicate: ({ queryKey, state }) =>
        queryKey.length > 2 &&
        (queryKey[2] !== 'handovers' || before.mark !== mark) &&
        (before.mark !== undefined || state.data !== undefined),
    });
  }, [mark, steps, writing, queryClient, tripId]);
}

/** VietQR details of the member's own contribution, read fresh each time the dialog opens. */
export function usePaymentInstruction(tripId: string, contributionId: string, enabled: boolean) {
  const { fund } = useRepositories();
  return useQuery({
    queryKey: [...fundKeys.part(tripId, 'instruction'), contributionId],
    queryFn: ({ signal }) => fund.paymentInstruction(contributionId, signal),
    enabled,
    staleTime: 0,
    retry: false,
  });
}

const POLL_EVERY_MS = 3000;
/** payOS links live 15 minutes; stop polling a little after that. */
const POLL_FOR_MS = 20 * 60_000;

/**
 * Reads one payment attempt and polls it every few seconds while it is open and the page is
 * visible. Once it settles, the Fund and its lists are read again: only the server books money.
 */
export function usePaymentAttempt(tripId: string, attemptId: string | null) {
  const { fund } = useRepositories();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: fundKeys.payment(attemptId ?? ''),
    queryFn: ({ signal }) => fund.paymentAttempt(attemptId ?? '', signal),
    enabled: Boolean(attemptId),
    retry: (count, error) => count < 1 && !(isApiError(error) && error.status === 404),
    refetchInterval: (current) => {
      const attempt = current.state.data;
      if (!attempt) return current.state.status === 'error' ? false : POLL_EVERY_MS;
      if (isTerminalPayment(attempt)) return false;
      return Date.now() - Date.parse(attempt.created_at) < POLL_FOR_MS ? POLL_EVERY_MS : false;
    },
    refetchIntervalInBackground: false,
  });
  const settled = query.data && isTerminalPayment(query.data) ? query.data.status : null;
  useEffect(() => {
    if (settled) void queryClient.invalidateQueries({ queryKey: fundKeys.fund(tripId) });
  }, [settled, queryClient, tripId]);
  return query;
}

/** The current receipt of an expense, fetched only while someone is looking at it. */
export function useExpenseReceipt(expenseId: string, version: number, enabled: boolean) {
  const { fund } = useRepositories();
  return useQuery({
    queryKey: fundKeys.receipt(expenseId, version),
    queryFn: ({ signal }) => fund.expenseReceipt(expenseId, signal),
    enabled,
    gcTime: 0,
    retry: false,
  });
}

/** What the member attached to a reported transfer, fetched only while someone looks at it. */
export function useContributionEvidence({ id, version }: Contribution, enabled: boolean) {
  const { fund } = useRepositories();
  return useQuery({
    queryKey: fundKeys.evidence(id, version),
    queryFn: ({ signal }) => fund.contributionEvidence(id, signal),
    enabled,
    gcTime: 0,
    retry: false,
  });
}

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
export function useFundWrite<Input, Output = void>(
  tripId: string,
  run: (repository: FundRepository, fund: Fund, input: Input) => Promise<Output>,
) {
  const { fund } = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: fundKeys.fund(tripId),
    mutationFn: (input: Input) => {
      const current = queryClient.getQueryData<Fund | null>(fundKeys.fund(tripId));
      if (!current) throw new Error('Fund not loaded');
      return run(fund, current, input);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: fundKeys.fund(tripId) }),
  });
}

export interface ReissueResult {
  contribution: Contribution;
  /** `skipped`: it changed or needs no new code. `unsent`: an earlier one failed first. */
  state: 'done' | 'skipped' | 'failed' | 'unsent';
  error?: unknown;
}

/** Conflicts that concern one contribution only; anything else stops the whole run. */
const ONE_PERSON_ONLY = new Set([
  'PAYMENT_IN_PROGRESS',
  'INVALID_TRANSITION',
  'MEMBER_NOT_ACTIVE',
  'INSTRUCTION_STILL_VALID',
]);
const concernsOnePerson = (error: unknown) =>
  isApiError(error, 'VERSION_CONFLICT') ||
  (isApiError(error, 'STATE_CONFLICT') &&
    ONE_PERSON_ONLY.has((error.details as { reason?: string } | null)?.reason ?? ''));

/**
 * Gives several contributions a new code, one after another. Every write moves the Finance version,
 * so the Fund and the lists are read again before each. Nothing is ever sent twice, and an
 * unexpected failure stops the run: what was not sent stays as it was.
 */
export function useReissueMany(tripId: string) {
  const { fund } = useRepositories();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: fundKeys.fund(tripId),
    mutationFn: async ({ rows, reason }: { rows: Contribution[]; reason: string }) => {
      const results: ReissueResult[] = [];
      let stopped = false;
      for (const contribution of rows) {
        if (stopped) {
          results.push({ contribution, state: 'unsent' });
          continue;
        }
        try {
          const current = await fund.get(tripId);
          const now = current
            ? (await fund.requests(current.id))
                .flatMap((request) => request.contributions)
                .find((item) => item.id === contribution.id)
            : undefined;
          if (
            !current ||
            now?.status !== 'PENDING' ||
            now.amount !== contribution.amount ||
            !now.available_actions?.includes('REISSUE')
          ) {
            results.push({ contribution, state: 'skipped' });
            continue;
          }
          await fund.contributionAction(current, now, { action: 'reissue', reason });
          results.push({ contribution, state: 'done' });
        } catch (error) {
          results.push({ contribution, state: 'failed', error });
          stopped = !concernsOnePerson(error);
        }
      }
      return results;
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
