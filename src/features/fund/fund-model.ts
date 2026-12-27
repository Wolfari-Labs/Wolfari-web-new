import { Bus, MoreHorizontal, ShoppingBag } from 'lucide-react';
import { BedDouble, Camera, UtensilsCrossed } from '@/components/brand/icons';
import type { Contribution, ContributionRequest, Destination, Expense } from './fund-repository';

/** Expense categories the web offers; the server stores any short label. */
export const CATEGORIES = [
  {
    id: 'FOOD',
    icon: UtensilsCrossed,
    tone: 'bg-sun-soft text-sun-soft-foreground',
    bar: 'bg-sun',
  },
  { id: 'STAY', icon: BedDouble, tone: 'bg-success-soft text-success', bar: 'bg-success' },
  { id: 'TRANSPORT', icon: Bus, tone: 'bg-info-soft text-info', bar: 'bg-info' },
  {
    id: 'ACTIVITY',
    icon: Camera,
    tone: 'bg-accent-soft text-accent-soft-foreground',
    bar: 'bg-accent',
  },
  { id: 'SHOPPING', icon: ShoppingBag, tone: 'bg-danger-soft text-danger', bar: 'bg-danger' },
  {
    id: 'OTHER',
    icon: MoreHorizontal,
    tone: 'bg-surface-muted text-muted-foreground',
    bar: 'bg-muted-foreground',
  },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]['id'];

export function categoryOf(expense: Pick<Expense, 'category'>) {
  return CATEGORIES.find((item) => item.id === expense.category) ?? CATEGORIES[5];
}

/** Money arrives as whole-VND decimal strings; sum exactly with BigInt. */
export const sum = (values: string[]) => values.reduce((total, value) => total + BigInt(value), 0n);

/** A share of the whole from 0 to 1, exact to four digits. */
export const ratio = (part: bigint, whole: bigint) =>
  whole > 0n ? Number((part * 10_000n) / whole) / 10_000 : 0;

export function spentByCategory(expenses: Expense[]) {
  const confirmed = expenses.filter((expense) => expense.status === 'CONFIRMED');
  return CATEGORIES.map((category) => ({
    category,
    amount: sum(
      confirmed.filter((item) => categoryOf(item).id === category.id).map((item) => item.amount),
    ),
  }));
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
