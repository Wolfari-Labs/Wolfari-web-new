import {
  RECEIPT_MAX_BYTES,
  RECEIPT_TYPES,
  type BankTransfer,
  type Closure,
  type ClosureBlockerKind,
  type Handover,
  type PaymentAttempt,
  type PaymentException,
  type Refund,
} from './advanced-repository';
import type { Destination } from './fund-repository';
import type { TONES } from './fund-helpers';

type Tone = keyof typeof TONES;

export const isTerminalPayment = (attempt: Pick<PaymentAttempt, 'status'>) =>
  attempt.status === 'SUCCEEDED' || attempt.status === 'FAILED' || attempt.status === 'EXPIRED';

/** Still running, or settled but waiting for reconciliation: no new payment or report yet. */
export const paymentInFlight = (attempt: PaymentAttempt) =>
  !isTerminalPayment(attempt) || attempt.needs_reconciliation;

/** The hosted page may be opened only while the attempt is open and its link has not expired. */
export const paymentLinkOpen = (attempt: PaymentAttempt, now = Date.now()) =>
  Boolean(attempt.payment_url) &&
  !isTerminalPayment(attempt) &&
  (!attempt.expires_at || Date.parse(attempt.expires_at) > now);

export const PAYMENT_TONE: Record<PaymentAttempt['status'], Tone> = {
  CREATED: 'info',
  PENDING: 'warning',
  SUCCEEDED: 'success',
  FAILED: 'danger',
  EXPIRED: 'neutral',
};
export const EXCEPTION_TONE: Record<PaymentException['processing_status'], Tone> = {
  NEEDS_REVIEW: 'warning',
  PROCESSED: 'success',
  IGNORED: 'neutral',
};
export const TRANSFER_TONE: Record<BankTransfer['processing_status'], Tone> = {
  MATCHED: 'success',
  UNMATCHED: 'info',
  NEEDS_REVIEW: 'warning',
  IGNORED: 'neutral',
  RESOLVED: 'success',
};
export const REFUND_TONE: Record<Refund['status'], Tone> = {
  PENDING: 'warning',
  HOLDER_REPORTED: 'info',
  CONFIRMED: 'success',
  CANCELLED: 'neutral',
  REVERSED: 'neutral',
};
export const CLOSURE_TONE: Record<Closure['status'], Tone> = {
  PENDING_CONFIRMATIONS: 'warning',
  CANCELLED: 'neutral',
  COMPLETED: 'success',
};
export const HANDOVER_TONE: Record<Handover['status'], Tone> = {
  NOMINATED: 'info',
  ACCEPTED: 'warning',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
};

/** Review reasons the server sends as codes; anything else is the Holder's own note. */
export const EXCEPTION_REASONS = [
  'AMOUNT_MISMATCH',
  'ACCOUNT_MISMATCH',
  'MERCHANT_MISMATCH',
  'ORDER_INFO_MISMATCH',
  'REQUEST_MISMATCH',
  'QUERY_MISMATCH',
  'PAYMENT_LINK_MISMATCH',
  'DESTINATION_SCOPE_MISMATCH',
  'PAYOS_REVIEW_REQUIRED',
  'PREVIOUS_HOLDER_REVIEW_REQUIRED',
] as const;
export type ExceptionReason = (typeof EXCEPTION_REASONS)[number];
export const exceptionReasonCode = (reason: string) =>
  (EXCEPTION_REASONS as readonly string[]).includes(reason) ? (reason as ExceptionReason) : null;

/** Every closure condition, in the order the checklist shows them. */
export const CLOSURE_CONDITIONS: ClosureBlockerKind[] = [
  'BALANCE_NOT_ZERO',
  'CONTRIBUTIONS_OPEN',
  'EXPENSES_OPEN',
  'REFUNDS_OPEN',
  'PAYMENTS_OPEN',
  'PAYMENT_WEBHOOKS_OPEN',
  'BANK_TRANSFERS_REVIEW',
  'HOLDER_HANDOVER_OPEN',
];

export interface Viewer {
  archived?: boolean;
  me: string | null;
  isOwner: boolean;
  isHolder: boolean;
  holderId: string;
  /** Active members of the trip. */
  memberCount: number;
}

/**
 * Who may confirm a refund was received follows the payer (the Holder, as far as the client can
 * tell): the recipient, else the Owner, else the assigned verifier. The server checks again.
 */
export function refundConfirmer(refund: Refund, viewer: Viewer) {
  if (refund.next_confirmer_user_id !== undefined)
    return Boolean(viewer.me && refund.next_confirmer_user_id === viewer.me);
  const recipient = refund.member_user_id;
  if (recipient !== (refund.payer_user_id ?? viewer.holderId)) return recipient === viewer.me;
  if (viewer.memberCount <= 1) return recipient === viewer.me;
  if (!viewer.isHolder && viewer.isOwner) return true;
  return refund.verifier_user_id === viewer.me;
}

/** The refund actions this viewer may take now; the server is the final judge. */
export function refundActions(refund: Refund, viewer: Viewer) {
  const actions = refund.available_actions;
  if (actions) {
    // Cancelling money a former Holder kept is another question, put to today's Holder.
    const kept = refund.previous_holder_confirmation_required === true;
    return {
      reportPaid: actions.includes('REPORT_PAID'),
      assignVerifier: actions.includes('ASSIGN_VERIFIER'),
      confirmReceived: actions.includes('CONFIRM_RECEIVED'),
      confirmNonreceipt: actions.includes('CONFIRM_NONRECEIPT'),
      cancel: actions.includes('CANCEL') && !kept,
      takeBack: actions.includes('CANCEL') && kept,
      requestReversal: actions.includes('REQUEST_REVERSAL'),
      consentReversal: actions.includes('CONSENT_REVERSAL'),
      cancelReversal: actions.includes('CANCEL_REVERSAL'),
      reverse: actions.includes('REVERSE'),
    };
  }
  const recipient = refund.member_user_id === viewer.me;
  const open = refund.status === 'PENDING' || refund.status === 'HOLDER_REPORTED';
  const confirmed = refund.status === 'CONFIRMED';
  return {
    reportPaid: viewer.isHolder && refund.status === 'PENDING',
    // Only when Owner, Holder and recipient are the same person does someone else verify.
    assignVerifier:
      viewer.isOwner && viewer.isHolder && recipient && open && viewer.memberCount > 1,
    confirmReceived: refund.status === 'HOLDER_REPORTED' && refundConfirmer(refund, viewer),
    confirmNonreceipt:
      recipient && refund.status === 'HOLDER_REPORTED' && !refund.nonreceipt_confirmed_at,
    cancel:
      viewer.isOwner &&
      (refund.status === 'PENDING' ||
        (refund.status === 'HOLDER_REPORTED' && Boolean(refund.nonreceipt_confirmed_at))),
    // A server that does not list the actions does not know these two either.
    takeBack: false,
    cancelReversal: false,
    requestReversal: viewer.isHolder && confirmed && !refund.reversal_requested_at,
    consentReversal:
      recipient &&
      confirmed &&
      Boolean(refund.reversal_requested_at) &&
      !refund.reversal_consented_at,
    reverse:
      viewer.isHolder &&
      confirmed &&
      Boolean(refund.reversal_consented_at) &&
      Boolean(refund.reversal_reason),
  };
}

/** Short form of a long hash or ID for people to compare by eye. */
export const shortId = (value: string) => `${value.slice(0, 8)}…${value.slice(-4)}`;

/** Day, month and time in the trip time zone, e.g. "21 thg 11, 15:20". */
export function formatWhen(value: string, timeZone: string, language: string) {
  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'vi-VN', {
    timeZone,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

/** Checks a picked receipt the way the server will (type and the 10 MiB limit). */
export function checkReceipt(file: File) {
  if (!(RECEIPT_TYPES as readonly string[]).includes(file.type))
    return 'fundAdvanced.receipt.wrongType' as const;
  if (file.size < 1 || file.size > RECEIPT_MAX_BYTES) return 'fundAdvanced.receipt.tooBig' as const;
  return null;
}

/**
 * Whether contributions can be collected: an active, default account the Holder confirmed.
 * Otherwise what is missing, so the page can say who has to do what.
 */
export type ReceivingState = 'ready' | 'noDefault' | 'unconfirmed' | 'none';
export function receivingState(destinations: Destination[]): ReceivingState {
  const active = destinations.filter((item) => item.active);
  if (active.some((item) => item.is_default && item.confirmed_by_holder_at)) return 'ready';
  if (active.some((item) => item.confirmed_by_holder_at)) return 'noDefault';
  return active.length > 0 ? 'unconfirmed' : 'none';
}
