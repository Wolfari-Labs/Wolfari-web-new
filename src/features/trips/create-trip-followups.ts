import { useQueryClient } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { rememberDestinations } from './pending-destinations';
import { tripKeys } from './queries';
import type { Trip } from './trips-repository';

export interface TripExtras {
  cover: File | null;
  emails: string[];
  destinations: string[];
}

export interface FollowUpResult {
  coverFailed: boolean;
  /** Emails whose invitation could not be sent. */
  invitesFailed: string[];
  /** Free text is not an identified place. It awaits an explicit choice. */
  pendingDestinations: string[];
}

/** What the create dialog hands to the trip page through the history entry. */
export interface CreatedState {
  tripId: string;
  userId: string;
  created: FollowUpResult;
}

/** The follow-up result from a history entry, if it holds one (anything else is ignored). */
export function readCreated(state: unknown, trip: Trip): FollowUpResult | null {
  const entry = state as Partial<CreatedState> | null;
  if (entry?.tripId !== trip.id || entry.userId !== trip.current_membership.user_id) return null;
  const created = entry.created;
  return created &&
    typeof created.coverFailed === 'boolean' &&
    Array.isArray(created.invitesFailed) &&
    created.invitesFailed.every((item) => typeof item === 'string') &&
    Array.isArray(created.pendingDestinations) &&
    created.pendingDestinations.every((name) => typeof name === 'string')
    ? created
    : null;
}

/**
 * What the create-trip dialog does once the trip exists: the API only takes these on a trip,
 * so each runs after creation. A failure never undoes the trip; it is reported instead.
 */
export function useTripFollowUps() {
  const { trips, crew } = useRepositories();
  const queryClient = useQueryClient();

  return async function run(trip: Trip, extras: TripExtras): Promise<FollowUpResult> {
    const result: FollowUpResult = {
      coverFailed: false,
      invitesFailed: [],
      pendingDestinations: extras.destinations,
    };
    rememberDestinations(trip, extras.destinations);

    if (extras.cover) {
      try {
        await trips.uploadCover(trip.id, extras.cover);
      } catch {
        result.coverFailed = true;
      }
    }

    // Each invitation moves the membership revision on, so read it fresh before every one.
    for (const email of new Set(extras.emails)) {
      try {
        const current = await trips.get(trip.id);
        await crew.invite(trip.id, current.membership_revision, { type: 'EMAIL', email });
      } catch {
        result.invitesFailed.push(email);
      }
    }

    await Promise.all([
      queryClient.invalidateQueries({ queryKey: tripKeys.all }),
      // Invitations live under the trip's own key, so the line above refreshes them too.
      queryClient.invalidateQueries({ queryKey: ['plan', trip.id] }),
    ]);
    return result;
  };
}
