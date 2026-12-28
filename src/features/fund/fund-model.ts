import type { BrandIconName } from '@/components/brand/brand-icons';
import type { Contribution, ContributionRequest, Destination, Expense } from './fund-repository';

/**
 * Expense categories the web offers; the server stores any short label. `color` is defined with the
 * Fund page's styles.
 */
export const CATEGORIES = [
  { id: 'FOOD', icon: 'food', color: 'var(--k-food)' },
  { id: 'STAY', icon: 'hotel', color: 'var(--k-bed)' },
  { id: 'TRANSPORT', icon: 'car', color: 'var(--k-bus)' },
  { id: 'ACTIVITY', icon: 'camera', color: 'var(--k-cam)' },
  { id: 'SHOPPING', icon: 'shopping', color: 'var(--k-shop)' },
  { id: 'OTHER', icon: 'others', color: 'var(--k-etc)' },
] as const satisfies { id: string; icon: BrandIconName; color: string }[];
export type CategoryId = (typeof CATEGORIES)[number]['id'];

export function categoryOf(expense: Pick<Expense, 'category'>) {
  return CATEGORIES.find((item) => item.id === expense.category) ?? CATEGORIES[5];
}

/** Money arrives as whole-VND decimal strings; sum exactly with BigInt. */
export const sum = (values: string[]) => values.reduce((total, value) => total + BigInt(value), 0n);

/** A share of the whole from 0 to 1, exact to four digits. */
export const ratio = (part: bigint, whole: bigint) =>
  whole > 0n ? Number((part * 10_000n) / whole) / 10_000 : 0;

/** What was paid and what waits for approval in each category that has either. */
export function spendingByCategory(expenses: Expense[]) {
  const of = (id: CategoryId, status: Expense['status']) =>
    sum(
      expenses
        .filter((item) => item.status === status && categoryOf(item).id === id)
        .map((item) => item.amount),
    );
  return CATEGORIES.map((category) => ({
    category,
    paid: of(category.id, 'CONFIRMED'),
    waiting: of(category.id, 'SUBMITTED'),
  })).filter((item) => item.paid + item.waiting > 0n);
}

/** The calendar day (in the trip time zone) an expense belongs to: when paid, else when written. */
export function expenseDay(expense: Expense, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(expense.paid_at ?? expense.created_at));
}

/** Newest first: by when it was paid, else when it was written. */
export const newestFirst = (expenses: Expense[]) =>
  [...expenses].sort(
    (first, second) =>
      Date.parse(second.paid_at ?? second.created_at) -
      Date.parse(first.paid_at ?? first.created_at),
  );

export interface MemberTotals {
  userId: string;
  /** Confirmed into the Fund. */
  paid: bigint;
  /** Asked for and not yet confirmed, waived or cancelled. */
  due: bigint;
}

/** What each member has put into the Fund and still owes, from every contribution request. */
export function memberTotals(requests: ContributionRequest[]) {
  const totals = new Map<string, MemberTotals>();
  for (const contribution of requests.flatMap((request) => request.contributions)) {
    const entry = totals.get(contribution.member_user_id) ?? {
      userId: contribution.member_user_id,
      paid: 0n,
      due: 0n,
    };
    if (contribution.status === 'CONFIRMED') entry.paid += BigInt(contribution.amount);
    if (contribution.status === 'PENDING' || contribution.status === 'TRANSFER_REPORTED')
      entry.due += BigInt(contribution.amount);
    totals.set(contribution.member_user_id, entry);
  }
  return [...totals.values()];
}

export const isOpen = (contribution: Contribution) =>
  contribution.status === 'PENDING' || contribution.status === 'TRANSFER_REPORTED';

/** Only an active account can receive money or be confirmed; inactive ones are history. */
export const receivingAccount = (destinations: Destination[]) =>
  destinations.find((item) => item.is_default && item.active) ??
  destinations.find((item) => item.active);

/** The ways the web and the phone app offer; the server keeps any short text. */
export const PAYMENT_METHODS = ['BANK_TRANSFER', 'CASH', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const isPaymentMethod = (value: string | null | undefined): value is PaymentMethod =>
  (PAYMENT_METHODS as readonly (string | null | undefined)[]).includes(value);
