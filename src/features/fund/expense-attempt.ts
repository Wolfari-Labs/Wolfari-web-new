import { ApiError, apiRequest, isApiError, newIdempotencyKey } from '@/lib/api/client';
import { localDate, zonedInstant } from '@/features/plan/itinerary-model';
import type { Expense, Fund, NewExpense } from './fund-repository';

export function expenseTime(date: string, timeZone: string, now = new Date()) {
  if (!date) return null;
  const today = localDate(now, timeZone);
  if (date > today) return undefined;
  return date === today ? now.toISOString() : zonedInstant(date, '12:00', timeZone);
}

// Keep the original finance version, instant and upload reference for an identical replay.
// Persist only operation and draft identifiers plus the review flag, never amounts or receipts.
export interface ExpenseAttempt {
  fund: Fund;
  input: NewExpense;
  submit: boolean;
  createKey: string;
  submitKey: string;
  draft?: Expense;
  needsReview?: boolean;
  remember: (step: 'create' | 'submit') => void;
}

interface ExpenseReference {
  id: string;
  draftId?: string;
  review?: boolean;
}
const changed = 'wolfari:expense-reference';
const fallback = new Map<string, ExpenseReference>();

export function subscribeToExpenseReferences(listener: () => void) {
  window.addEventListener(changed, listener);
  return () => window.removeEventListener(changed, listener);
}

export function expenseReference(key: string): ExpenseReference | null {
  const local = fallback.get(key);
  if (local) return local;
  try {
    const stored = sessionStorage.getItem(key);
    if (!stored) return null;
    // Existing tabs may have stored just the operation ID.
    if (!stored.startsWith('{')) return { id: stored };
    const ref = JSON.parse(stored) as ExpenseReference;
    return typeof ref?.id === 'string' && ref.id ? ref : null;
  } catch {
    return null;
  }
}

function storeReference(key: string, ref: ExpenseReference | null) {
  try {
    if (ref) sessionStorage.setItem(key, ref.draftId || ref.review ? JSON.stringify(ref) : ref.id);
    else sessionStorage.removeItem(key);
    fallback.delete(key);
  } catch {
    // In privacy mode the current page still protects the form and the separate draft list.
    if (ref) fallback.set(key, ref);
    else fallback.delete(key);
  }
  window.dispatchEvent(new Event(changed));
}

export function pendingExpense(key: string) {
  return expenseReference(key)?.id ?? null;
}
export function forgetExpense(key: string, id: string) {
  if (pendingExpense(key) === id) storeReference(key, null);
}
export function expenseAttempt(
  key: string,
  fund: Fund,
  input: NewExpense,
  submit: boolean,
): ExpenseAttempt {
  const createKey = newIdempotencyKey();
  const submitKey = newIdempotencyKey();
  return {
    fund,
    input,
    submit,
    createKey,
    submitKey,
    remember(step) {
      storeReference(key, {
        id: step === 'create' ? createKey : submitKey,
        draftId: this.draft?.id,
        review: this.needsReview,
      });
    },
  };
}

/** Once the server requests operator review, only GET-based reconciliation is safe. */
export async function runExpenseStep<T>(
  attempt: ExpenseAttempt | undefined,
  step: 'create' | 'submit',
  write: () => Promise<T>,
) {
  if (attempt?.needsReview) throw new ApiError({ status: 409, code: 'NEEDS_REVIEW' });
  attempt?.remember(step);
  try {
    return await write();
  } catch (error) {
    if (attempt && isApiError(error, 'NEEDS_REVIEW')) {
      attempt.needsReview = true;
      attempt.remember(step);
    }
    throw error;
  }
}

export function uncertainExpense(error: unknown) {
  return (
    !isApiError(error) ||
    error.status === 0 ||
    error.status >= 500 ||
    [408, 429].includes(error.status) ||
    error.code === 'IDEMPOTENCY_CONFLICT'
  );
}

export async function reconcileExpense(id: string, tripId: string) {
  try {
    const { data } = await apiRequest<{ operation_id: string; trip_id: string; state: string }>(
      '/operations/' + encodeURIComponent(id),
    );
    if (data.operation_id !== id || data.trip_id !== tripId) return 'unknown';
    if (data.state === 'SUCCEEDED') return 'recorded';
    if (data.state === 'FAILED') return 'failed';
    if (data.state === 'NEEDS_REVIEW') return 'review';
    if (data.state === 'PROCESSING' || data.state === 'PENDING_RECOVERY') return 'pending';
    return 'unknown';
  } catch (error) {
    // A 404 cannot prove a lost write never arrived. Require an explicit list check.
    return isApiError(error) && error.status === 404 ? 'missing' : 'unknown';
  }
}

export async function checkExpenseReference(key: string, id: string, tripId: string) {
  const result = await reconcileExpense(id, tripId);
  const ref = expenseReference(key);
  if (!ref || ref.id !== id) return 'unknown';
  if (result === 'review' && !ref.review) storeReference(key, { ...ref, review: true });
  // A later 404 or lost connection cannot release a known review lock.
  if (ref.review && result !== 'recorded' && result !== 'failed') return 'review';
  return result;
}
