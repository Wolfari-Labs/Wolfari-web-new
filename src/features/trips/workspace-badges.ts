import { useSession } from '@/features/auth/session';
import { isPending } from '@/features/crew/crew-model';
import { useInvitations } from '@/features/crew/queries';
import { useExpenses, useFund, useRequests } from '@/features/fund/queries';
import { usePlan, usePlanConflicts } from '@/features/plan/queries';
import type { Trip } from './trips-repository';

/**
 * How many things wait on *you* in each section, for the sidebar. Each count comes from data the
 * section itself shows, so the number and the page always agree; a failed read just shows nothing.
 */
export function useWorkspaceBadges(trip: Trip | undefined) {
  const { profile } = useSession();
  const tripId = trip?.id ?? '';
  const me = profile?.id ?? trip?.current_membership.user_id;
  const plan = usePlan(tripId, Boolean(trip));
  const conflicts = usePlanConflicts(tripId, Boolean(trip) && !trip?.archived_at);
  const invitations = useInvitations(
    tripId,
    Boolean(trip?.permissions.can_invite) && !trip?.archived_at,
  );
  const fund = useFund(tripId, Boolean(trip));
  const requests = useRequests(tripId, fund.data?.id);
  const expenses = useExpenses(tripId, fund.data?.id);
  const holder = Boolean(fund.data && fund.data.holder_user_id === me);

  const packing =
    plan.data?.packing_items.filter(
      (item) =>
        item.assigned_member_id === trip?.current_membership.id && item.status !== 'COMPLETED',
    ).length ?? 0;
  const crew = invitations.data?.filter(isPending).length ?? 0;
  const contributions = (requests.data ?? []).flatMap((request) => request.contributions);
  const budget =
    contributions.filter((item) => item.member_user_id === me && item.status === 'PENDING').length +
    (holder
      ? contributions.filter((item) => item.status === 'TRANSFER_REPORTED').length +
        (expenses.data ?? []).filter((item) => item.status === 'SUBMITTED').length
      : 0);

  // Schedule warnings are shown apart from to-dos: they are advice, not something owed.
  const itinerary = conflicts.data?.items.length ?? 0;

  return { packing, crew, budget, itinerary } as Partial<Record<string, number>>;
}
