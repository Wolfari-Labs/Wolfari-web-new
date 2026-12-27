import { useExpenses, useFund } from '@/features/fund/queries';
import { groupByDay, localDate, tripDates } from '@/features/plan/itinerary-model';
import type { Plan } from '@/features/plan/plan-repository';
import type { Trip } from './trips-repository';

export interface FocusDay {
  date: string;
  kind: 'today' | 'first';
}

/** Today while the trip is under way, else its first day; nothing once it is over. */
export function focusDay(trip: Trip, now = new Date()): FocusDay | null {
  const dates = tripDates(trip);
  const today = localDate(now, trip.timezone);
  if (dates.includes(today)) return { date: today, kind: 'today' };
  const first = dates[0];
  return first && today < first ? { date: first, kind: 'first' } : null;
}

/** The day's activities in itinerary order. */
export const activitiesOn = (trip: Trip, plan: Plan, date: string) =>
  groupByDay(plan, tripDates(trip), trip.timezone).days.get(date) ?? [];

/** How a section's own data arrived; anything but ready says so in place of the number. */
export type RowState = 'pending' | 'error' | 'ready';

export const rowState = (...queries: { isPending: boolean; isError: boolean }[]): RowState =>
  queries.some((query) => query.isError)
    ? 'error'
    : queries.some((query) => query.isPending)
      ? 'pending'
      : 'ready';

/** What the group spent: confirmed expenses only, the same ones the fund pays out. */
export function useSpending(trip: Trip) {
  const fund = useFund(trip.id);
  const expenses = useExpenses(trip.id, fund.data?.id);
  const confirmed = (expenses.data ?? []).filter((expense) => expense.status === 'CONFIRMED');
  return {
    fund,
    expenses,
    count: confirmed.length,
    total: confirmed.reduce((sum, expense) => sum + BigInt(expense.amount), 0n),
  };
}
