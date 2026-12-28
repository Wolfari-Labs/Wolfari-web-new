import type { components as PaymentComponents } from '@/lib/api/generated/finance-payments';
import type { components as ContributionComponents } from '@/lib/api/generated/finance-contributions';
import type { components as ReceiptComponents } from '@/lib/api/generated/finance-receipts';
import type { components as TransferComponents } from '@/lib/api/generated/finance-bank-transfers';
import type { components as RefundComponents } from '@/lib/api/generated/finance-refunds';
import type { components as ClosureComponents } from '@/lib/api/generated/finance-closures';
import type { components as HandoverComponents } from '@/lib/api/generated/finance-handovers';
import type { components as NoteComponents } from '@/lib/api/generated/finance-notes';
import { apiBlob, apiRequest } from '@/lib/api/client';
import { command, enc, pages } from './finance-command';
import type { Contribution, Destination, Expense, Fund } from './fund-repository';

export type PaymentAttempt = PaymentComponents['schemas']['PaymentAttempt'];
export type PaymentProvider = PaymentAttempt['provider'];
export type PaymentException = PaymentComponents['schemas']['PaymentException'];
export type PaymentInstruction = ContributionComponents['schemas']['PaymentInstruction'];
export type FileReference = ReceiptComponents['schemas']['FileReference'];
export type BankTransfer = TransferComponents['schemas']['BankTransfer'];
export type BankTransferResolution = TransferComponents['schemas']['BankTransferResolution'];
type RefundRow = RefundComponents['schemas']['Refund'];
export type Refund = Omit<RefundRow, 'available_actions'> & {
  available_actions?: (NonNullable<RefundRow['available_actions']>[number] | 'CANCEL_REVERSAL')[];
  /** A former Holder reported paying, nobody got it: today's Holder cancels once it came back. */
  previous_holder_confirmation_required?: boolean;
};
export type Closure = ClosureComponents['schemas']['Closure'];
export type ClosureReadiness = ClosureComponents['schemas']['ClosureReadiness'];
export type ClosureBlockerKind = ClosureComponents['schemas']['ClosureBlocker']['kind'];
type HandoverRow = HandoverComponents['schemas']['Handover'];
/** The money figures are absent on snapshots taken before the server kept them. */
export type HandoverSnapshot = NonNullable<HandoverRow['snapshot']> & {
  /** What the old Holder really holds now: the balance less refunds already paid out. */
  cash_to_hand_over?: string | null;
  /** Refunds the Holder paid that nobody confirmed yet, so the balance still counts them. */
  reported_refund_amount?: string | null;
  /** Transfers members reported; not in the balance, settled one by one afterwards. */
  reported_contribution_amount?: string | null;
};
export type Handover = Omit<HandoverRow, 'snapshot'> & {
  snapshot: HandoverSnapshot | null;
  /** Someone confirmed since the last dispute, even when a new snapshot hides the timestamps. */
  confirmation_outstanding?: boolean;
};
export type FinancialNote = NoteComponents['schemas']['FinancialNote'];

/**
 * Something the group paid for outside the Fund. Amount and payer are only for reference: a note
 * never moves money, never changes a balance and never creates a debt or refund.
 */
export interface NoteInput {
  description: string;
  /** Whole VND digits, or null for no amount. */
  amount: string | null;
  /** A current member, or null when nobody is named. */
  payerUserId: string | null;
}
/** The server's limit, counted in Unicode code points. */
export const NOTE_MAX_LENGTH = 2000;

export type ExceptionResolution =
  | {
      resolution: 'LINKED';
      linkedAttemptId: string;
      reason: string;
      /** Only the Holder may attest that money sent to the previous Holder was handed over. */
      previousHolderTransferConfirmed: boolean;
    }
  | { resolution: 'NO_FINANCIAL_EFFECT'; reason: string };

export type RefundAction =
  | 'report-paid'
  | 'confirm-received'
  | 'confirm-nonreceipt'
  | 'cancel'
  | 'request-reversal'
  | 'consent-reversal'
  | 'cancel-reversal'
  | 'reverse'
  | 'assign-verifier';
export type ClosureAction = 'confirm' | 'cancel' | 'remind';

/** A new VietQR bank account to receive contributions (Owner only). */
export interface NewDestination {
  bankCode: string;
  accountNumber: string;
  accountName: string;
  isDefault: boolean;
}
/** Only the fields that change; recipient changes and reactivation clear the Holder's consent. */
export interface DestinationPatch {
  bankCode?: string;
  accountNumber?: string;
  accountName?: string;
  active?: boolean;
  isDefault?: boolean;
}

/** NAPAS account numbers: 1–19 letters or digits once spaces are removed. */
export const normalizeAccountNumber = (value: string) => value.replace(/\s+/g, '');
export const isAccountNumber = (value: string) => /^[A-Za-z0-9]{1,19}$/.test(value);
export type HandoverAction = 'accept' | 'confirm' | 'cancel' | 'dispute' | 'refresh-snapshot';

/** Receipts the server accepts: JPEG, PNG or PDF of at most 10 MiB. */
export const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

/**
 * Payments, receipts, reconciliation, refunds, closure and Holder hand-over. Writes carry the
 * versions the screen last read; the server re-checks who may act and in which state.
 */
export interface AdvancedFundRepository {
  /** Owner adds a receiving account; it stays unconfirmed until the Holder confirms it. */
  createDestination(fund: Fund, input: NewDestination): Promise<void>;
  /** Owner edits, (de)activates or sets the default receiving account. */
  updateDestination(fund: Fund, destination: Destination, patch: DestinationPatch): Promise<void>;

  /** VietQR transfer details for the member's own PENDING contribution (API086). */
  paymentInstruction(contributionId: string, signal?: AbortSignal): Promise<PaymentInstruction>;
  /** Starts an online payment (API090); payOS needs the Gateway return page as `returnUrl`. */
  createPayment(
    fund: Fund,
    contribution: Contribution,
    provider: PaymentProvider,
    returnUrl?: string,
  ): Promise<PaymentAttempt>;
  paymentAttempt(attemptId: string, signal?: AbortSignal): Promise<PaymentAttempt>;
  /** Holder asks the provider again; no money moves (API092). */
  reconcilePayment(attemptId: string, reason: string): Promise<void>;
  paymentExceptions(fundId: string, signal?: AbortSignal): Promise<PaymentException[]>;
  resolvePaymentException(
    fund: Fund,
    exception: PaymentException,
    input: ExceptionResolution,
  ): Promise<void>;
  bankTransfers(fundId: string, signal?: AbortSignal): Promise<BankTransfer[]>;
  resolveBankTransfer(
    fund: Fund,
    transfer: BankTransfer,
    resolution: BankTransferResolution,
    note: string,
  ): Promise<void>;

  /** Stages a private file; it becomes readable only once an expense binds it. */
  uploadReceipt(fundId: string, file: File): Promise<FileReference>;
  /** Binds a staged receipt to a DRAFT expense (creator or Owner). */
  attachReceipt(fund: Fund, expense: Expense, objectKey: string): Promise<void>;
  /** The current receipt of an expense, for any current member. */
  expenseReceipt(expenseId: string, signal?: AbortSignal): Promise<Blob>;
  /** What a member attached when reporting a transfer; for that member and the current Holder. */
  contributionEvidence(contributionId: string, signal?: AbortSignal): Promise<Blob>;

  refunds(fundId: string, signal?: AbortSignal): Promise<Refund[]>;
  createRefund(
    fund: Fund,
    input: { memberUserId: string; amount: string; reason: string },
  ): Promise<void>;
  refundAction(
    fund: Fund,
    refund: Refund,
    action: RefundAction,
    extra?: {
      reason?: string;
      verifierUserId?: string;
      /** Only for `cancel`: the Holder says a former Holder gave this money back. */
      previousHolderTransferConfirmed?: true;
    },
  ): Promise<void>;

  closureReadiness(fundId: string, signal?: AbortSignal): Promise<ClosureReadiness>;
  closures(fundId: string, signal?: AbortSignal): Promise<Closure[]>;
  createClosure(fund: Fund): Promise<void>;
  closureAction(closure: Closure, action: ClosureAction, reason?: string): Promise<void>;

  /** Notes outside the Fund, newest first; readable even once the Fund is closed. */
  notes(fundId: string, signal?: AbortSignal): Promise<FinancialNote[]>;
  /** Any current member, while the Fund is open. */
  createNote(fund: Fund, input: NoteInput): Promise<void>;
  /** The note's creator, or the Owner, while the Fund is open. */
  updateNote(fund: Fund, note: FinancialNote, input: NoteInput): Promise<void>;
  deleteNote(fund: Fund, note: FinancialNote): Promise<void>;

  handovers(fundId: string, signal?: AbortSignal): Promise<Handover[]>;
  createHandover(fund: Fund, newHolderUserId: string): Promise<void>;
  handoverAction(
    fund: Fund,
    handover: Handover,
    action: HandoverAction,
    reason?: string,
  ): Promise<void>;
}

const noteBody = (input: NoteInput) => ({
  description: input.description.trim(),
  amount: input.amount || null,
  payer_user_id: input.payerUserId || null,
});

export function createApiAdvancedRepository(): AdvancedFundRepository {
  const versions = (fund: Fund, entity: { version: number }) => ({
    expected_finance_version: fund.finance_version,
    expected_version: entity.version,
  });
  return {
    async createDestination(fund, input) {
      await command('POST', `/funds/${enc(fund.id)}/destinations`, {
        expected_finance_version: fund.finance_version,
        destination_type: 'VIETQR',
        bank_code: input.bankCode,
        account_number: normalizeAccountNumber(input.accountNumber),
        account_name: input.accountName.trim(),
        active: true,
        is_default: input.isDefault,
      });
    },
    async updateDestination(fund, destination, patch) {
      await command('PATCH', `/funds/${enc(fund.id)}/destinations/${enc(destination.id)}`, {
        ...versions(fund, destination),
        ...(patch.bankCode !== undefined ? { bank_code: patch.bankCode } : {}),
        ...(patch.accountNumber !== undefined
          ? { account_number: normalizeAccountNumber(patch.accountNumber) }
          : {}),
        ...(patch.accountName !== undefined ? { account_name: patch.accountName.trim() } : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
        ...(patch.isDefault !== undefined ? { is_default: patch.isDefault } : {}),
      });
    },
    async paymentInstruction(contributionId, signal) {
      const { data } = await apiRequest<PaymentInstruction>(
        `/contributions/${enc(contributionId)}/vietqr`,
        { signal },
      );
      return data;
    },
    async createPayment(fund, contribution, provider, returnUrl) {
      // A replay of the same key returns the same attempt, never a second payment.
      return command<PaymentAttempt>(
        'POST',
        `/contributions/${enc(contribution.id)}/payment-attempts`,
        {
          ...versions(fund, contribution),
          provider,
          ...(provider === 'PAYOS' && returnUrl ? { return_url: returnUrl } : {}),
        },
      );
    },
    async paymentAttempt(attemptId, signal) {
      const { data } = await apiRequest<PaymentAttempt>(`/payment-attempts/${enc(attemptId)}`, {
        signal,
      });
      return data;
    },
    async reconcilePayment(attemptId, reason) {
      await command(
        'POST',
        `/payment-attempts/${enc(attemptId)}/reconcile`,
        { reason },
        { operationIsResult: true },
      );
    },
    paymentExceptions: (fundId, signal) =>
      pages<PaymentException>(`/funds/${enc(fundId)}/payment-exceptions`, signal),
    async resolvePaymentException(fund, exception, input) {
      await command('POST', `/payment-exceptions/${enc(exception.id)}/resolve`, {
        expected_finance_version: fund.finance_version,
        resolution: input.resolution,
        reason: input.reason.trim(),
        ...(input.resolution === 'LINKED'
          ? {
              linked_attempt_id: input.linkedAttemptId.trim().toLowerCase(),
              ...(input.previousHolderTransferConfirmed
                ? { previous_holder_transfer_confirmed: true }
                : {}),
            }
          : {}),
      });
    },
    async bankTransfers(fundId, signal) {
      const { data } = await apiRequest<{ items: BankTransfer[] }>(
        `/funds/${enc(fundId)}/bank-transfers`,
        { signal },
      );
      return data.items;
    },
    async resolveBankTransfer(fund, transfer, resolution, note) {
      await command('POST', `/funds/${enc(fund.id)}/bank-transfers/${enc(transfer.id)}/resolve`, {
        expected_finance_version: fund.finance_version,
        resolution,
        note: note.trim(),
      });
    },

    async uploadReceipt(fundId, file) {
      // No idempotent replay: a retry may stage another temporary file, which expires unbound.
      const form = new FormData();
      form.append('file', file, file.name);
      const { data } = await apiRequest<FileReference>(`/funds/${enc(fundId)}/receipts`, {
        method: 'POST',
        body: form,
      });
      return data;
    },
    async attachReceipt(fund, expense, objectKey) {
      await command('PATCH', `/expenses/${enc(expense.id)}`, {
        ...versions(fund, expense),
        receipt_object_key: objectKey,
      });
    },
    expenseReceipt: (expenseId, signal) =>
      apiBlob(`/expenses/${enc(expenseId)}/receipt`, { signal }),
    contributionEvidence: (contributionId, signal) =>
      apiBlob(`/contributions/${enc(contributionId)}/evidence`, { signal }),

    refunds: (fundId, signal) => pages<Refund>(`/funds/${enc(fundId)}/refunds`, signal),
    async createRefund(fund, input) {
      await command('POST', `/funds/${enc(fund.id)}/refunds`, {
        expected_finance_version: fund.finance_version,
        member_user_id: input.memberUserId,
        amount: input.amount,
        reason: input.reason.trim(),
      });
    },
    async refundAction(fund, refund, action, extra = {}) {
      const body: Record<string, unknown> = versions(fund, refund);
      if (action === 'assign-verifier') body.verifier_user_id = extra.verifierUserId;
      if (
        action === 'cancel' ||
        action === 'confirm-nonreceipt' ||
        action === 'request-reversal' ||
        action === 'cancel-reversal' ||
        action === 'reverse'
      )
        body.reason = extra.reason?.trim();
      if (
        action === 'cancel' &&
        refund.previous_holder_confirmation_required &&
        extra.previousHolderTransferConfirmed
      )
        body.previous_holder_transfer_confirmed = true;
      await command('POST', `/refunds/${enc(refund.id)}/${action}`, body);
    },

    async closureReadiness(fundId, signal) {
      const { data } = await apiRequest<ClosureReadiness>(
        `/funds/${enc(fundId)}/closure-readiness`,
        { signal },
      );
      return data;
    },
    closures: (fundId, signal) => pages<Closure>(`/funds/${enc(fundId)}/closures`, signal),
    async createClosure(fund) {
      await command('POST', `/funds/${enc(fund.id)}/closures`, {
        expected_finance_version: fund.finance_version,
      });
    },
    async closureAction(closure, action, reason) {
      // Confirmation binds to the exact snapshot hash the member reviewed.
      const body =
        action === 'confirm'
          ? { snapshot_hash: closure.snapshot_hash }
          : action === 'cancel'
            ? { reason: reason?.trim() }
            : {};
      await command('POST', `/closures/${enc(closure.id)}/${action}`, body);
    },

    notes: (fundId, signal) => pages<FinancialNote>(`/funds/${enc(fundId)}/notes`, signal),
    async createNote(fund, input) {
      await command('POST', `/funds/${enc(fund.id)}/notes`, {
        expected_finance_version: fund.finance_version,
        ...noteBody(input),
      });
    },
    async updateNote(fund, note, input) {
      await command('PATCH', `/notes/${enc(note.id)}`, {
        ...versions(fund, note),
        ...noteBody(input),
      });
    },
    async deleteNote(fund, note) {
      await command('DELETE', `/notes/${enc(note.id)}`, versions(fund, note));
    },

    async handovers(fundId, signal) {
      const { data } = await apiRequest<{ items: Handover[] }>(
        `/funds/${enc(fundId)}/holder-handovers`,
        { signal },
      );
      return data.items;
    },
    async createHandover(fund, newHolderUserId) {
      await command('POST', `/funds/${enc(fund.id)}/holder-handovers`, {
        expected_finance_version: fund.finance_version,
        new_holder_user_id: newHolderUserId,
      });
    },
    async handoverAction(fund, handover, action, reason) {
      const body: Record<string, unknown> = versions(fund, handover);
      // Both Holders confirm the very snapshot they saw; a stale one is refused.
      if (action === 'confirm')
        body.expected_snapshot_finance_version = handover.snapshot_finance_version;
      if (action === 'cancel' || action === 'dispute') body.reason = reason?.trim();
      await command('POST', `/holder-handovers/${enc(handover.id)}/${action}`, body);
    },
  };
}
