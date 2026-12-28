import type { components } from '@/lib/api/generated/finance-history';

/**
 * API162 `GET /funds/{fund_id}/history`: who did what to the Fund and when, newest first. It is a
 * business log, not the ledger: an action need not move money, and it carries no old or new
 * field values, only the record it touched, its version step and the reason given.
 */
export type FundAuditEntry = components['schemas']['FundAuditEntry'];
export interface HistoryPage {
  items: FundAuditEntry[];
  /** Opaque, bound to the Fund and the reader; null on the last page. */
  nextCursor: string | null;
}

/** Actions the server lists in member history (finance-service HISTORY_ACTIONS). */
export const HISTORY_ACTIONS = [
  'ENABLE_FUND',
  'UPDATE_FUND_BUDGET',
  'CREATE_PAYMENT_DESTINATION',
  'UPDATE_PAYMENT_DESTINATION',
  'CONFIRM_PAYMENT_DESTINATION',
  'CREATE_CONTRIBUTION_REQUEST',
  'UPDATE_CONTRIBUTION_REQUEST',
  'UPDATE_CONTRIBUTION_AMOUNT',
  'WAIVE_CONTRIBUTION',
  'CANCEL_CONTRIBUTION',
  'REISSUE_CONTRIBUTION',
  'REPORT_TRANSFER',
  'CONFIRM_RECEIVED',
  'REJECT_TRANSFER',
  'REVERSE_CONTRIBUTION',
  'CREATE_EXPENSE',
  'UPDATE_EXPENSE',
  'DELETE_EXPENSE',
  'SUBMIT_EXPENSE',
  'WITHDRAW_EXPENSE',
  'CONFIRM_EXPENSE',
  'REJECT_EXPENSE',
  'REVERSE_EXPENSE',
  'CREATE_FINANCIAL_NOTE',
  'UPDATE_FINANCIAL_NOTE',
  'DELETE_FINANCIAL_NOTE',
  'CREATE_REFUND',
  'CREATE_HOLDER_HANDOVER',
  'ACCEPT_HOLDER_HANDOVER',
  'REFRESH_HOLDER_HANDOVER',
  'CONFIRM_HOLDER_HANDOVER',
  'CANCEL_HOLDER_HANDOVER',
  'DISPUTE_HOLDER_HANDOVER',
  'ASSIGN_REFUND_VERIFIER',
  'REPORT_REFUND_PAID',
  'CONFIRM_REFUND_RECEIVED',
  'CONFIRM_REFUND_NONRECEIPT',
  'CANCEL_REFUND',
  'REQUEST_REFUND_REVERSAL',
  'CONSENT_REFUND_REVERSAL',
  'CANCEL_REFUND_REVERSAL',
  'REVERSE_REFUND',
  'CREATE_CLOSURE',
  'CONFIRM_CLOSURE',
  'CANCEL_CLOSURE',
  'REMIND_CLOSURE',
  'CREATE_PAYMENT_ATTEMPT',
  'RECONCILE_PAYMENT_ATTEMPT',
  'RESOLVE_PAYMENT_EXCEPTION',
  'CONFIRM_PROVIDER_PAYMENT',
  'CONFIRM_BANK_TRANSFER',
  'LEAVE_MEMBER',
  'REMOVE_MEMBER',
] as const;
export type HistoryAction = (typeof HISTORY_ACTIONS)[number];

export const isHistoryAction = (action: string): action is HistoryAction =>
  (HISTORY_ACTIONS as readonly string[]).includes(action);

export const SYSTEM_ACTORS = [
  'MOMO_IPN',
  'MOMO_RECONCILIATION',
  'BANK_WEBHOOK:SEPAY',
  'PAYOS_WEBHOOK',
  'PAYOS_RECONCILIATION',
] as const;
export type SystemActor = (typeof SYSTEM_ACTORS)[number];
/** i18n keys cannot hold a colon: `BANK_WEBHOOK:SEPAY` reads as `BANK_WEBHOOK_SEPAY`. */
export const systemActorKey = (actor: SystemActor) =>
  actor.replace(':', '_') as
    | 'MOMO_IPN'
    | 'MOMO_RECONCILIATION'
    | 'BANK_WEBHOOK_SEPAY'
    | 'PAYOS_WEBHOOK'
    | 'PAYOS_RECONCILIATION';

/** The filter groups, each a part of the Fund page. */
export const HISTORY_GROUPS = [
  'fund',
  'contributions',
  'expenses',
  'refunds',
  'payments',
  'members',
] as const;
export type HistoryGroup = (typeof HISTORY_GROUPS)[number];

export function historyGroup(action: string): HistoryGroup {
  if (/CONTRIBUTION|TRANSFER|CONFIRM_RECEIVED/.test(action) && !action.includes('BANK'))
    return 'contributions';
  if (/EXPENSE|FINANCIAL_NOTE/.test(action)) return 'expenses';
  if (/REFUND/.test(action)) return 'refunds';
  if (/PAYMENT_ATTEMPT|PAYMENT_EXCEPTION|PROVIDER_PAYMENT|BANK_TRANSFER/.test(action))
    return 'payments';
  if (/MEMBER/.test(action)) return 'members';
  // Fund, budget, receiving accounts, Holder hand-over and closure.
  return 'fund';
}

/** Unknown actions (a newer server) still read as words instead of a code. */
export const humanizeAction = (action: string) =>
  action.charAt(0) + action.slice(1).toLowerCase().replaceAll('_', ' ');

/** Rows grouped by calendar day in the trip's time zone, keeping the server's order. */
export function byDay(entries: FundAuditEntry[], timeZone: string) {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const groups: { date: string; entries: FundAuditEntry[] }[] = [];
  for (const entry of entries) {
    const date = day.format(new Date(entry.occurred_at));
    const last = groups.at(-1);
    if (last?.date === date) last.entries.push(entry);
    else groups.push({ date, entries: [entry] });
  }
  return groups;
}
