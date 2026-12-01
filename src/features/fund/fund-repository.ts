import type { components as FundComponents } from '@/lib/api/generated/finance-fund';
import type { components as ContributionComponents } from '@/lib/api/generated/finance-contributions';
import type { components as ExpenseComponents } from '@/lib/api/generated/finance-expenses';
import { ApiError, apiRequest, newIdempotencyKey } from '@/lib/api/client';

export type Fund = FundComponents['schemas']['Fund'];
export type Destination = FundComponents['schemas']['Destination'];
export type LedgerEntry = FundComponents['schemas']['LedgerEntry'];
export type Bank = FundComponents['schemas']['Bank'];
export type ContributionRequest = ContributionComponents['schemas']['ContributionRequest'];
export type Contribution = ContributionComponents['schemas']['Contribution'];
export type Expense = ExpenseComponents['schemas']['Expense'];

export interface EnableFundInput {
  holderUserId: string;
  /** Whole VND digits, or empty for no budget. */
  budgetAmount: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
}
export interface NewExpense {
  title: string;
  amount: string;
  category: string;
  /** Instant the money was spent, if known. */
  paidAt: string | null;
  description: string | null;
}
export interface NewContributionRequest {
  title: string;
  note: string | null;
  dueAt: string | null;
  destinationId: string;
  allocations: { memberUserId: string; amount: string }[];
}

/**
 * Every Finance write carries the Fund's `finance_version` (and the entity's own version when it
 * changes one). The Fund is read again after each write; money is never added up on the client.
 */
export interface FundRepository {
  /** null when the trip has no Fund yet (404), which is not a zero balance. */
  get(tripId: string, signal?: AbortSignal): Promise<Fund | null>;
  enable(tripId: string, input: EnableFundInput): Promise<void>;
  destinations(fundId: string, signal?: AbortSignal): Promise<Destination[]>;
  /** Holder consents to receive money on this account (required before any contribution). */
  confirmDestination(fund: Fund, destination: Destination): Promise<void>;
  banks(signal?: AbortSignal): Promise<Bank[]>;
  ledger(fundId: string, signal?: AbortSignal): Promise<LedgerEntry[]>;
  expenses(fundId: string, signal?: AbortSignal): Promise<Expense[]>;
  requests(fundId: string, signal?: AbortSignal): Promise<ContributionRequest[]>;
  createExpense(fund: Fund, input: NewExpense, submit: boolean): Promise<void>;
  expenseAction(
    fund: Fund,
    expense: Expense,
    action: 'submit' | 'confirm' | 'reject' | 'delete',
    reason?: string,
  ): Promise<void>;
  createRequest(fund: Fund, input: NewContributionRequest): Promise<void>;
  contributionAction(
    fund: Fund,
    contribution: Contribution,
    action: 'report' | 'confirm' | 'reject',
    reason?: string,
  ): Promise<void>;
}

interface Operation {
  operation_id: string;
  state: 'PROCESSING' | 'PENDING_RECOVERY' | 'SUCCEEDED' | 'FAILED' | 'NEEDS_REVIEW';
  error_code?: string | null;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends a Finance command with one Idempotency-Key. A 202 means the outcome is not known yet:
 * poll the operation, and once it succeeded send the very same request again to get the result.
 * A new key is never minted for the same intent.
 */
async function command<T>(method: 'POST' | 'PATCH' | 'DELETE', path: string, body: unknown) {
  const idempotencyKey = newIdempotencyKey();
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await apiRequest<T | Operation>(path, { method, body, idempotencyKey });
    if (result.status !== 202) return result.data as T;
    const operation = result.data as Operation;
    for (let poll = 0; poll < 20; poll++) {
      await wait(Math.min(500 * 2 ** poll, 4000));
      const { data } = await apiRequest<Operation>(
        `/operations/${encodeURIComponent(operation.operation_id)}`,
      );
      if (data.state === 'SUCCEEDED') break;
      if (data.state === 'FAILED' || data.state === 'NEEDS_REVIEW')
        throw new ApiError({
          status: 409,
          code: data.error_code ?? (data.state === 'FAILED' ? 'STATE_CONFLICT' : 'NEEDS_REVIEW'),
          correlationId: result.correlationId,
        });
    }
  }
  throw new ApiError({ status: 503, code: 'OPERATION_PENDING', retryable: true });
}

const enc = encodeURIComponent;

async function pages<T>(path: string, signal?: AbortSignal) {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const { data }: { data: { items: T[]; next_cursor: string | null } } = await apiRequest(path, {
      query: { limit: 100, cursor },
      signal,
    });
    items.push(...data.items);
    cursor = data.next_cursor;
  } while (cursor && items.length < 1000);
  return items;
}

export function createApiFundRepository(): FundRepository {
  return {
    async get(tripId, signal) {
      try {
        return (await apiRequest<Fund>(`/trips/${enc(tripId)}/fund`, { signal })).data;
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    async enable(tripId, input) {
      await command('POST', `/trips/${enc(tripId)}/fund`, {
        holder_user_id: input.holderUserId,
        currency: 'VND',
        ...(input.budgetAmount ? { budget_amount: input.budgetAmount } : {}),
        destination: {
          destination_type: 'VIETQR',
          bank_code: input.bankCode,
          account_number: input.accountNumber.trim(),
          account_name: input.accountName.trim(),
          is_default: true,
          active: true,
        },
      });
    },
    async destinations(fundId, signal) {
      const { data } = await apiRequest<Destination[]>(`/funds/${enc(fundId)}/destinations`, {
        signal,
      });
      return data;
    },
    async confirmDestination(fund, destination) {
      await command('POST', `/funds/${enc(fund.id)}/destinations/${enc(destination.id)}/confirm`, {
        expected_finance_version: fund.finance_version,
        expected_version: destination.version,
      });
    },
    async banks(signal) {
      const { data } = await apiRequest<{ items: Bank[] }>('/finance/banks', { signal });
      return data.items;
    },
    ledger: (fundId, signal) => pages<LedgerEntry>(`/funds/${enc(fundId)}/transactions`, signal),
    expenses: (fundId, signal) => pages<Expense>(`/funds/${enc(fundId)}/expenses`, signal),
    requests: (fundId, signal) =>
      pages<ContributionRequest>(`/funds/${enc(fundId)}/contribution-requests`, signal),
    async createExpense(fund, input, submit) {
      const expense = await command<Expense>('POST', `/funds/${enc(fund.id)}/expenses`, {
        expected_finance_version: fund.finance_version,
        title: input.title.trim(),
        amount: input.amount,
        category: input.category,
        paid_at: input.paidAt,
        description: input.description?.trim() || null,
      });
      if (submit)
        await command('POST', `/expenses/${enc(expense.id)}/submit`, {
          expected_finance_version: expense.finance_version,
          expected_version: expense.version,
        });
    },
    async expenseAction(fund, expense, action, reason) {
      const versions = {
        expected_finance_version: fund.finance_version,
        expected_version: expense.version,
      };
      const path = `/expenses/${enc(expense.id)}`;
      if (action === 'delete') await command('DELETE', path, versions);
      else if (action === 'confirm')
        await command('POST', `${path}/confirm`, {
          ...versions,
          paid_at: expense.paid_at ?? new Date().toISOString(),
          payment_method: expense.payment_method ?? 'FUND',
        });
      else if (action === 'reject')
        await command('POST', `${path}/reject`, { ...versions, reason });
      else await command('POST', `${path}/submit`, versions);
    },
    async createRequest(fund, input) {
      await command('POST', `/funds/${enc(fund.id)}/contribution-requests`, {
        expected_finance_version: fund.finance_version,
        title: input.title.trim(),
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
        ...(input.dueAt ? { due_at: input.dueAt } : {}),
        contributions: input.allocations.map((item) => ({
          member_user_id: item.memberUserId,
          amount: item.amount,
          destination_id: input.destinationId,
        })),
      });
    },
    async contributionAction(fund, contribution, action, reason) {
      const versions = {
        expected_finance_version: fund.finance_version,
        expected_version: contribution.version,
      };
      const path = `/contributions/${enc(contribution.id)}`;
      if (action === 'report') await command('POST', `${path}/report-transfer`, versions);
      else if (action === 'confirm') await command('POST', `${path}/confirm-received`, versions);
      else await command('POST', `${path}/reject-transfer`, { ...versions, reason });
    },
  };
}
