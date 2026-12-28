import { ApiError } from '@/lib/api/client';
import type { MockStore } from './advanced-repository.mock';
import type { FundAuditEntry, HistoryAction, HistoryPage } from './history-model';

const PAGE = 20;

/**
 * The mock Fund's history, read back from its records the way the server logs each write: one
 * entry per step a record went through, newest first. Writes made in the mock show up at once
 * because they change those records.
 */
export function mockHistory(store: MockStore): FundAuditEntry[] {
  const entries: FundAuditEntry[] = [];
  const add = (
    action: HistoryAction,
    at: string | null | undefined,
    actor: string | null,
    entityType: string,
    entityId: string,
    toVersion: number | null = null,
    reason: string | null = null,
  ) => {
    if (!at) return;
    entries.push({
      id: `${entityId}:${action}:${at}`,
      fund_id: store.fund.id,
      action,
      actor_user_id: actor,
      system_actor: null,
      entity_type: entityType,
      entity_id: entityId,
      from_version: toVersion && toVersion > 1 ? toVersion - 1 : null,
      to_version: toVersion,
      reason,
      correlation_id: '00000000-0000-4000-8000-000000000000',
      occurred_at: at,
    });
  };

  for (const destination of store.destinations)
    add(
      'CONFIRM_PAYMENT_DESTINATION',
      destination.confirmed_by_holder_at,
      store.fund.holder_user_id,
      'PaymentDestination',
      destination.id,
      Math.max(destination.version, 2),
    );
  for (const request of store.requests) {
    add(
      'CREATE_CONTRIBUTION_REQUEST',
      request.created_at,
      request.created_by_user_id,
      'ContributionRequest',
      request.id,
      1,
    );
    for (const item of request.contributions) {
      add(
        'REPORT_TRANSFER',
        item.member_reported_at,
        item.member_user_id,
        'Contribution',
        item.id,
        2,
      );
      add(
        'CONFIRM_RECEIVED',
        item.confirmed_at,
        item.confirmed_by_user_id,
        'Contribution',
        item.id,
        Math.max(item.version, item.member_reported_at ? 3 : 2),
      );
    }
  }
  for (const expense of store.expenses) {
    add('CREATE_EXPENSE', expense.created_at, expense.created_by_user_id, 'Expense', expense.id, 1);
    // Each step after the first moves the record on one version, as the server counts them.
    const decided = expense.submitted_at ? 3 : 2;
    add(
      'SUBMIT_EXPENSE',
      expense.submitted_at,
      expense.created_by_user_id,
      'Expense',
      expense.id,
      2,
    );
    add(
      'CONFIRM_EXPENSE',
      expense.confirmed_at,
      expense.confirmed_by_user_id,
      'Expense',
      expense.id,
      Math.max(expense.version, decided),
    );
    if (expense.status === 'REJECTED')
      add(
        'REJECT_EXPENSE',
        expense.updated_at,
        store.fund.holder_user_id,
        'Expense',
        expense.id,
        decided,
      );
  }
  for (const { handoverId, actor, reason, at } of store.disputes)
    add('DISPUTE_HOLDER_HANDOVER', at, actor, 'HolderHandover', handoverId, null, reason);
  for (const { refundId, actor, reason, at } of store.droppedReversals)
    add('CANCEL_REFUND_REVERSAL', at, actor, 'Refund', refundId, null, reason);
  for (const note of store.notes)
    add(
      'CREATE_FINANCIAL_NOTE',
      note.created_at,
      note.created_by_user_id,
      'FinancialNote',
      note.id,
      1,
    );

  // The Fund was turned on before anything else happened to it.
  const first = entries.reduce(
    (earliest, entry) => (entry.occurred_at < earliest ? entry.occurred_at : earliest),
    '2026-11-01T02:00:00.000Z',
  );
  add(
    'ENABLE_FUND',
    new Date(Date.parse(first) - 3_600_000).toISOString(),
    store.ownerId,
    'Fund',
    store.fund.id,
    1,
  );

  return entries.sort(
    (a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.id.localeCompare(a.id),
  );
}

/** One page of the mock history; the cursor is the offset, opaque to the client. */
export function mockHistoryPage(store: MockStore, cursor?: string | null): HistoryPage {
  const offset = cursor ? Number(cursor.replace(/^o/, '')) : 0;
  if (!Number.isInteger(offset) || offset < 0)
    throw new ApiError({ status: 400, code: 'VALIDATION_FAILED' });
  const all = mockHistory(store);
  const items = all.slice(offset, offset + PAGE);
  return { items, nextCursor: offset + PAGE < all.length ? `o${offset + PAGE}` : null };
}
