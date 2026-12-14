import { useSession } from '@/features/auth/session';
import { isPending } from '@/features/crew/crew-model';
import { useInvitations } from '@/features/crew/queries';
import { sum } from '@/features/fund/fund-model';
import { useExpenses, useFund, useRequests } from '@/features/fund/queries';
import { usePlan, usePlanConflicts } from '@/features/plan/queries';
import type { Trip } from './trips-repository';

export type TodoKind =
  'contribute' | 'confirmTransfers' | 'approveExpenses' | 'packing' | 'invitations' | 'conflicts';

/** One kind of thing waiting on you, where to deal with it, and how many there are. */
export interface Todo {
  kind: TodoKind;
  /** Workspace section, with a query when the section has its own tabs. */
  to: string;
  count: number;
  /** Total VND when the to-do is money you owe. */
  amount?: bigint;
}

/**
 * What waits on *you* in this trip. Each item comes from data its section itself shows, so the
 * sidebar badges, the overview and the pages always agree; a failed read just leaves it out.
 */
export function useTripTodos(trip: Trip | undefined) {
  const { profile } = useSession();
  const tripId = trip?.id ?? '';
  const me = profile?.id ?? trip?.current_membership.user_id;
  const plan = usePlan(tripId, Boolean(trip));
  const conflicts = usePlanConflicts(
    tripId,
    trip?.archived_at ? undefined : plan.data?.plan_version,
  );
  const invitations = useInvitations(
    tripId,
    Boolean(trip?.permissions.can_invite) && !trip?.archived_at,
  );
  const fund = useFund(tripId, Boolean(trip));
  const requests = useRequests(tripId, fund.data?.id);
  const expenses = useExpenses(tripId, fund.data?.id);
  const holder = Boolean(fund.data && fund.data.holder_user_id === me);

  const contributions = (requests.data ?? []).flatMap((request) => request.contributions);
  const owed = contributions.filter(
    (item) => item.member_user_id === me && item.status === 'PENDING',
  );
  const all: Todo[] = [
    {
      kind: 'contribute',
      to: 'budget?tab=contributions',
      count: owed.length,
      amount: sum(owed.map((item) => item.amount)),
    },
    {
      kind: 'confirmTransfers',
      to: 'budget?tab=contributions',
      count: holder
        ? contributions.filter((item) => item.status === 'TRANSFER_REPORTED').length
        : 0,
    },
    {
      kind: 'approveExpenses',
      to: 'budget',
      count: holder
        ? (expenses.data ?? []).filter((item) => item.status === 'SUBMITTED').length
        : 0,
    },
    {
      kind: 'packing',
      to: 'packing',
      count:
        plan.data?.packing_items.filter(
          (item) =>
            item.assigned_member_id === trip?.current_membership.id && item.status !== 'COMPLETED',
        ).length ?? 0,
    },
    {
      kind: 'invitations',
      to: 'crew',
      count: invitations.data?.filter(isPending).length ?? 0,
    },
    // Schedule warnings are advice, not something owed; the sidebar shows them apart.
    { kind: 'conflicts', to: 'itinerary', count: conflicts.data?.items.length ?? 0 },
  ];
  return all.filter((todo) => todo.count > 0);
}

/** Per-section counts for the sidebar, from the same to-dos the overview lists. */
export function useWorkspaceBadges(trip: Trip | undefined) {
  const todos = useTripTodos(trip);
  const count = (...kinds: TodoKind[]) =>
    todos
      .filter((todo) => kinds.includes(todo.kind))
      .reduce((total, todo) => total + todo.count, 0);
  return {
    packing: count('packing'),
    crew: count('invitations'),
    budget: count('contribute', 'confirmTransfers', 'approveExpenses'),
    itinerary: count('conflicts'),
  } as Partial<Record<string, number>>;
}
