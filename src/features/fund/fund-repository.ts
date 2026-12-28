import type { components as FundComponents } from '@/lib/api/generated/finance-fund';
import type { components as ContributionComponents } from '@/lib/api/generated/finance-contributions';
import type { components as ExpenseComponents } from '@/lib/api/generated/finance-expenses';
import { ApiError, apiRequest } from '@/lib/api/client';
import { createApiAdvancedRepository, type AdvancedFundRepository } from './advanced-repository';
import { command, enc, pages } from './finance-command';
import { runExpenseStep, type ExpenseAttempt } from './expense-attempt';
import type { FundAuditEntry, HistoryPage } from './history-model';

export type Fund = FundComponents['schemas']['Fund'];
export type Destination = FundComponents['schemas']['Destination'];
export type LedgerEntry = FundComponents['schemas']['LedgerEntry'];
export type Bank = FundComponents['schemas']['Bank'];
export type Contribution = ContributionComponents['schemas']['Contribution'] & {
  /** The member attached a file to the report; absent on an older server. */
  transfer_evidence_available?: boolean;
};
export type ContributionRequest = Omit<
  ContributionComponents['schemas']['ContributionRequest'],
  'contributions'
> & { contributions: Contribution[] };
export type Expense = ExpenseComponents['schemas']['Expense'];
export type ContributionAction =
  | { action: 'report'; evidenceObjectKey?: string }
  | { action: 'confirm'; previousHolderTransferConfirmed?: true }
  | { action: 'reject' | 'waive' | 'cancel' | 'reissue' | 'reverse'; reason: string }
  | { action: 'amount'; amount: string };

export interface EnableFundInput {
  holderUserId: string;
  /** Whole VND digits, or empty for no budget. */
  budgetAmount: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
}
export interface NewExpense {
  advancedByUserId?: string;
  title: string;
  amount: string;
  category: string;
  /** Instant the money was spent, if known. */
  paidAt: string | null;
  description: string | null;
  /** A staged receipt (see `uploadReceipt`) the new expense binds. */
  receiptObjectKey?: string | null;
}
/** When and how the Holder paid an expense they approve. */
export interface ExpensePayment {
  paidAt: string;
  method: string;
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
export interface FundRepository extends AdvancedFundRepository {
  /** null when the trip has no Fund yet (404), which is not a zero balance. */
  get(tripId: string, signal?: AbortSignal): Promise<Fund | null>;
  enable(tripId: string, input: EnableFundInput): Promise<void>;
  destinations(fundId: string, signal?: AbortSignal): Promise<Destination[]>;
  /** Holder consents to receive money on this account (required before any contribution). */
  confirmDestination(fund: Fund, destination: Destination): Promise<void>;
  banks(signal?: AbortSignal): Promise<Bank[]>;
  ledger(fundId: string, signal?: AbortSignal): Promise<LedgerEntry[]>;
  /** API162: one page of who changed what, newest first; pass `nextCursor` for the next. */
  history(fundId: string, cursor?: string | null, signal?: AbortSignal): Promise<HistoryPage>;
  expenses(fundId: string, signal?: AbortSignal): Promise<Expense[]>;
  requests(fundId: string, signal?: AbortSignal): Promise<ContributionRequest[]>;
  createExpense(
    fund: Fund,
    input: NewExpense,
    submit: boolean,
    attempt?: ExpenseAttempt,
  ): Promise<void>;
  expenseAction(
    fund: Fund,
    expense: Expense,
    action: 'submit' | 'confirm' | 'reject' | 'delete' | 'withdraw' | 'reverse',
    reason?: string,
    payment?: ExpensePayment,
  ): Promise<void>;
  setExpenseAdvancer(fund: Fund, expense: Expense, member: string | null): Promise<void>;
  createRequest(fund: Fund, input: NewContributionRequest): Promise<void>;
  contributionAction(
    fund: Fund,
    contribution: Contribution,
    input: ContributionAction,
  ): Promise<void>;
}

export function createApiFundRepository(): FundRepository {
  return {
    ...createApiAdvancedRepository(),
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
    async history(fundId, cursor, signal) {
      const { data } = await apiRequest<{ items: FundAuditEntry[]; next_cursor: string | null }>(
        `/funds/${enc(fundId)}/history`,
        { query: { limit: 50, cursor }, signal },
      );
      return { items: data.items, nextCursor: data.next_cursor };
    },
    expenses: (fundId, signal) =>
      pages<Expense>(`/funds/${enc(fundId)}/expenses`, signal, (row) => row.finance_version),
    requests: (fundId, signal) =>
      pages<ContributionRequest>(
        `/funds/${enc(fundId)}/contribution-requests`,
        signal,
        (row) => row.finance_version,
      ),
    async createExpense(fund, input, submit, attempt) {
      // Replaying after creation was acknowledged must never start another draft.
      const expense =
        attempt?.draft ??
        (await runExpenseStep(attempt, 'create', () =>
          command<Expense>(
            'POST',
            `/funds/${enc(fund.id)}/expenses`,
            {
              expected_finance_version: fund.finance_version,
              title: input.title.trim(),
              amount: input.amount,
              category: input.category,
              paid_at: input.paidAt,
              description: input.description?.trim() || null,
              ...(input.advancedByUserId ? { advanced_by_user_id: input.advancedByUserId } : {}),
              ...(input.receiptObjectKey ? { receipt_object_key: input.receiptObjectKey } : {}),
            },
            { idempotencyKey: attempt?.createKey },
          ),
        ));
      if (submit) {
        if (expense.status !== 'DRAFT') return;
        if (attempt) attempt.draft = expense;
        await runExpenseStep(attempt, 'submit', () =>
          command(
            'POST',
            `/expenses/${enc(expense.id)}/submit`,
            {
              expected_finance_version: expense.finance_version,
              expected_version: expense.version,
            },
            { idempotencyKey: attempt?.submitKey },
          ),
        );
      }
    },
    async setExpenseAdvancer(fund, expense, member) {
      await command('PATCH', `/expenses/${enc(expense.id)}`, {
        expected_finance_version: fund.finance_version,
        expected_version: expense.version,
        advanced_by_user_id: member,
      });
    },
    async expenseAction(fund, expense, action, reason, payment) {
      const versions = {
        expected_finance_version: fund.finance_version,
        expected_version: expense.version,
      };
      const path = `/expenses/${enc(expense.id)}`;
      if (action === 'delete') await command('DELETE', path, versions);
      else if (action === 'confirm')
        await command('POST', `${path}/confirm`, {
          ...versions,
          paid_at: payment?.paidAt ?? expense.paid_at ?? new Date().toISOString(),
          payment_method: payment?.method ?? expense.payment_method ?? 'FUND',
        });
      else if (action === 'reject' || action === 'reverse')
        await command('POST', `${path}/${action}`, { ...versions, reason });
      else await command('POST', `${path}/${action}`, versions);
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
    async contributionAction(fund, contribution, input) {
      const versions = {
        expected_finance_version: fund.finance_version,
        expected_version: contribution.version,
      };
      const path = `/contributions/${enc(contribution.id)}`;
      if (input.action === 'report')
        await command('POST', `${path}/report-transfer`, {
          ...versions,
          ...(input.evidenceObjectKey ? { evidence_object_key: input.evidenceObjectKey } : {}),
        });
      else if (input.action === 'confirm') {
        const required = contribution.previous_holder_confirmation_required === true;
        if (required && !input.previousHolderTransferConfirmed)
          throw new ApiError({
            status: 409,
            code: 'STATE_CONFLICT',
            details: { reason: 'PREVIOUS_HOLDER_CONFIRMATION_REQUIRED' },
          });
        await command('POST', `${path}/confirm-received`, {
          ...versions,
          ...(required && input.previousHolderTransferConfirmed
            ? { previous_holder_transfer_confirmed: true }
            : {}),
        });
      } else if (input.action === 'amount') {
        await command('PATCH', path, { ...versions, amount: input.amount });
      } else {
        const action = input.action === 'reject' ? 'reject-transfer' : input.action;
        await command('POST', `${path}/${action}`, { ...versions, reason: input.reason.trim() });
      }
    },
  };
}
