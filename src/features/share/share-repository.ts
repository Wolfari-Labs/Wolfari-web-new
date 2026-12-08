import { ApiError } from '@/lib/api/client';
import type { PlanRepository, Plan } from '@/features/plan/plan-repository';
import { groupByDay, localTime, tripDates } from '@/features/plan/itinerary-model';
import type { Trip, TripsRepository } from '@/features/trips/trips-repository';

/**
 * Public, read-only links to a trip (`/share/:shareId`), behind the `share` flag. The backend has
 * no share API yet, so a link is a snapshot kept in this browser: it opens only here, and only
 * until the Owner turns it off. A snapshot carries what is meant for outsiders and nothing else:
 * the trip's public description, its days and the places on them. Money, member names, private
 * notes and descriptions stay out.
 */
export interface SharedItem {
  /** Wall-clock HH:mm in the trip time zone; null for a day-only activity. */
  time: string | null;
  title: string;
  place: string | null;
  note: string | null;
}

export interface SharedTrip {
  share_id: string;
  trip_id: string;
  name: string;
  description: string | null;
  timezone: string;
  start_at: string;
  end_at: string;
  places: string[];
  /** Only the count: who travels is not public. */
  member_count: number;
  days: { date: string; items: SharedItem[] }[];
  created_at: string;
  updated_at: string;
}

export interface ShareLink {
  share_id: string;
  created_at: string;
  updated_at: string;
}

export interface ShareRepository {
  /** The trip's live link, or null when it has none. */
  current(tripId: string): Promise<ShareLink | null>;
  /** Makes the link, or refreshes the snapshot behind the existing one (same address). */
  publish(tripId: string): Promise<ShareLink>;
  /** Turns the link off; the address stops working. */
  revoke(tripId: string): Promise<void>;
  /** What a visitor sees; RESOURCE_NOT_FOUND once the link is off or unknown. */
  view(shareId: string): Promise<SharedTrip>;
}

/** The public snapshot of a trip and its plan. */
export function shareSnapshot(
  trip: Trip,
  plan: Plan,
  memberCount: number,
): Omit<SharedTrip, 'share_id' | 'created_at' | 'updated_at'> {
  const dates = tripDates(trip);
  const { days } = groupByDay(plan, dates, trip.timezone);
  const placeName = new Map(plan.selected_locations.map((place) => [place.id, place.name]));
  return {
    trip_id: trip.id,
    name: trip.name,
    description: trip.public_description,
    timezone: trip.timezone,
    start_at: trip.start_at,
    end_at: trip.end_at,
    places: plan.selected_locations.map((place) => place.name),
    member_count: memberCount,
    days: dates.map((date) => ({
      date,
      items: (days.get(date) ?? []).map((activity) => ({
        time: activity.starts_at ? localTime(activity.starts_at, trip.timezone) : null,
        title: activity.title,
        place: activity.selected_location_id
          ? (placeName.get(activity.selected_location_id) ?? null)
          : null,
        note: activity.public_description,
      })),
    })),
  };
}

/** The address a visitor opens. */
export const shareUrl = (shareId: string) =>
  `${window.location.origin}/share/${encodeURIComponent(shareId)}`;

const STORAGE_KEY = 'wolfari.shares.v1';
const notFound = () => new ApiError({ status: 404, code: 'RESOURCE_NOT_FOUND' });

/** A share id that is hard to guess: 16 random bytes, URL-safe. */
function newShareId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Builds snapshots from whichever trips and plan sources the app runs on, and keeps them in
 * `storage` (this browser) or, without one, in memory for the visit.
 */
export function createLocalShareRepository(options: {
  trips: Pick<TripsRepository, 'get' | 'members'>;
  plan: Pick<PlanRepository, 'get'>;
  storage?: Storage;
}): ShareRepository {
  const { trips, plan, storage } = options;
  let shares: Record<string, SharedTrip> = (() => {
    try {
      const saved = JSON.parse(storage?.getItem(STORAGE_KEY) ?? '{}') as unknown;
      return saved && typeof saved === 'object' ? (saved as Record<string, SharedTrip>) : {};
    } catch {
      return {};
    }
  })();
  const save = () => {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(shares));
    } catch {
      // A full or blocked storage keeps the link for this visit only.
    }
  };
  const ofTrip = (tripId: string) =>
    Object.values(shares).find((share) => share.trip_id === tripId) ?? null;
  const link = ({ share_id, created_at, updated_at }: SharedTrip): ShareLink => ({
    share_id,
    created_at,
    updated_at,
  });

  return {
    async current(tripId) {
      const share = ofTrip(tripId);
      return share ? link(share) : null;
    },
    async publish(tripId) {
      const [trip, current, members] = await Promise.all([
        trips.get(tripId),
        plan.get(tripId),
        trips.members(tripId),
      ]);
      if (trip.current_membership.role !== 'OWNER')
        throw new ApiError({ status: 403, code: 'FORBIDDEN' });
      const existing = ofTrip(tripId);
      const now = new Date().toISOString();
      const share: SharedTrip = {
        ...shareSnapshot(trip, current, members.length),
        share_id: existing?.share_id ?? newShareId(),
        created_at: existing?.created_at ?? now,
        updated_at: now,
      };
      shares = { ...shares, [share.share_id]: share };
      save();
      return link(share);
    },
    async revoke(tripId) {
      const share = ofTrip(tripId);
      if (!share) return;
      shares = Object.fromEntries(Object.entries(shares).filter(([id]) => id !== share.share_id));
      save();
    },
    async view(shareId) {
      const share = shares[shareId];
      if (!share) throw notFound();
      return structuredClone(share);
    },
  };
}
