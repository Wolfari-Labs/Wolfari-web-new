import { useQueryClient } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { foldText } from './dashboard-model';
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
  /** Destination names that found no place or could not be added. */
  placesFailed: string[];
}

/** What the create dialog hands to the trip page through the history entry. */
export interface CreatedState {
  created: FollowUpResult;
}

/** The follow-up result from a history entry, if it holds one (anything else is ignored). */
export function readCreated(state: unknown): FollowUpResult | null {
  const created = (state as Partial<CreatedState> | null)?.created;
  return created &&
    typeof created.coverFailed === 'boolean' &&
    Array.isArray(created.invitesFailed) &&
    Array.isArray(created.placesFailed)
    ? created
    : null;
}

/**
 * What the create-trip dialog does once the trip exists: the API only takes these on a trip,
 * so each runs after creation. A failure never undoes the trip; it is reported instead.
 */
export function useTripFollowUps() {
  const { trips, crew, plan } = useRepositories();
  const queryClient = useQueryClient();

  return async function run(trip: Trip, extras: TripExtras): Promise<FollowUpResult> {
    const result: FollowUpResult = { coverFailed: false, invitesFailed: [], placesFailed: [] };

    if (extras.cover) {
      try {
        await trips.uploadCover(trip.id, extras.cover);
      } catch {
        result.coverFailed = true;
      }
    }

    // Each invitation moves the membership revision on, so read it fresh before every one.
    for (const email of extras.emails) {
      try {
        const current = await trips.get(trip.id);
        await crew.invite(trip.id, current.membership_revision, { type: 'EMAIL', email });
      } catch {
        result.invitesFailed.push(email);
      }
    }

    // Selecting a place needs a token from a search on this trip; prefer an exact name match.
    for (const name of extras.destinations) {
      try {
        const found = await plan.searchPlaces(trip.id, { q: name });
        const wanted = foldText(name);
        const place = found.find((item) => foldText(item.name) === wanted) ?? found[0];
        if (!place) {
          result.placesFailed.push(name);
          continue;
        }
        const current = await plan.get(trip.id);
        await plan.selectPlace(trip.id, current.plan_version, place.selection_token);
      } catch {
        result.placesFailed.push(name);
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
