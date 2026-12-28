import type { components } from '@/lib/api/generated/trip-core';
import type { components as MemberComponents } from '@/lib/api/generated/trip-member-lifecycle';
import type { components as PlanComponents } from '@/lib/api/generated/plan';
import { localTimestamp } from '@/features/plan/itinerary-model';
import { apiBlob, apiRequest, newIdempotencyKey } from '@/lib/api/client';

export type DestinationDraft = components['schemas']['DestinationDraft'];
export type Recap = components['schemas']['Recap'];
export type TripStats = components['schemas']['TripStats'];
export type Trip = components['schemas']['Trip'];
export type Membership = MemberComponents['schemas']['Membership'];
export type Place = Pick<PlanComponents['schemas']['Location'], 'id' | 'name' | 'address'>;
export interface TripPage {
  items: Trip[];
  nextCursor: string | null;
}
export interface CreateTripInput {
  pendingDestinations?: string[];
  name: string;
  description?: string;
  /** Calendar dates (YYYY-MM-DD) in the trip time zone; end is the last day of the trip. */
  startDate: string;
  endDate: string;
  timezone?: string;
  /** Whole VND, digits only. */
  budgetAmount?: string;
  /** Reuse the same key when retrying the same submission. */
  requestId?: string;
}

/** Owner-only lifecycle commands; each carries the reason the server keeps in its audit log. */
export type LifecycleChange =
  | { action: 'ARCHIVE' | 'REOPEN' | 'DELETE'; reason: string }
  | { action: 'TRANSFER'; reason: string; newOwnerMemberId: string };
export type LifecycleAction = LifecycleChange['action'];
/** The committed outcome; the same request id replays it, even after a delete or transfer. */
export interface LifecycleResult {
  id: string;
  action: LifecycleAction;
  plan_version: number;
  membership_revision: number;
  export_revision: number;
  new_owner_user_id?: string;
  deleted?: boolean;
}

/**
 * Personal reminder, visible only to the person who set it.
 */
export interface Reminder {
  cancel_reason?: 'USER_CANCELLED' | 'SOURCE_CHANGED' | 'SOURCE_UNAVAILABLE' | 'TOO_LATE' | null;
  id: string;
  trip_id: string;
  source_type: 'ACTIVITY' | 'PACKING';
  source_id: string;
  remind_at: string;
  /** The item's time when the reminder was set; a moved item cancels the reminder. */
  source_at: string | null;
  status: 'PENDING' | 'PROCESSING' | 'SENT' | 'CANCELLED' | 'FAILED';
  last_error: string | null;
  created_at: string;
}
export interface NewReminder {
  sourceType: Reminder['source_type'];
  sourceId: string;
  /** In the future, no later than the item's time and at most a year ahead. */
  remindAt: string;
  /** The item's time as the plan shows it. Never sent: the server reads it from the plan itself. */
  sourceAt?: string;
}

export interface TripsRepository {
  list(options?: {
    cursor?: string;
    limit?: number;
    /** Without it the API leaves archived trips out; `ARCHIVED` lists only those. */
    lifecycle?: Trip['lifecycle'];
    /** Only trips whose [start_at, end_at) overlaps this window (ISO instants). */
    overlaps?: { from: string; to: string };
    signal?: AbortSignal;
  }): Promise<TripPage>;
  get(tripId: string, signal?: AbortSignal): Promise<Trip>;
  stats?(signal?: AbortSignal): Promise<TripStats>;
  recap?(tripId: string, signal?: AbortSignal): Promise<Recap>;
  destinationDraft(tripId: string, signal?: AbortSignal): Promise<DestinationDraft>;
  saveDestinationDraft(tripId: string, version: number, names: string[]): Promise<DestinationDraft>;
  cover(tripId: string, signal?: AbortSignal): Promise<Blob | null>;
  /** An authenticated thumbnail, available only to current members of the same trip. */
  memberAvatar(tripId: string, memberId: string, signal?: AbortSignal): Promise<Blob | null>;
  /** Current members (first page), owner first. */
  members(tripId: string, signal?: AbortSignal): Promise<Membership[]>;
  /** Places picked for the trip's shared plan. */
  places(tripId: string, signal?: AbortSignal): Promise<Place[]>;
  create(input: CreateTripInput): Promise<Trip>;
  /** Owner only. Rejected with 409 TRIP_RANGE_CONFLICT when planned days fall outside new dates. */
  update(trip: Trip, change: TripChange): Promise<Trip>;
  /** JPEG or PNG up to 5 MB; Owner or plan editor. */
  uploadCover(tripId: string, file: File): Promise<Trip>;
  removeCover(tripId: string): Promise<Trip>;
  /**
   * Owner only, against the revisions on screen (409 VERSION_CONFLICT otherwise). Archive and
   * delete need the fund closed or absent (409 FINANCE_OBLIGATION_BLOCKED); transfer needs an
   * active trip and another current member. Every action revokes pending invitations.
   */
  manage(trip: Trip, change: LifecycleChange, requestId: string): Promise<LifecycleResult>;
  /**
   * The current plan as PDF, for any current member: itinerary, packing and outfits, never fund
   * figures. 409 when the plan is too large, 503 while the server is busy making others.
   */
  planPdf(tripId: string, signal?: AbortSignal): Promise<Blob>;
  /** Your own reminders for the trip, newest first (at most 100). */
  reminders(
    tripId: string,
    signal?: AbortSignal,
  ): Promise<{ items: Reminder[]; deliveryEnabled?: boolean }>;
  /**
   * Not on an archived trip, and at most 50 waiting per trip (409 STATE_CONFLICT); a time the
   * server cannot use is a 400. The same request id replays the reminder it made.
   */
  createReminder(tripId: string, input: NewReminder, requestId: string): Promise<Reminder>;
  /** Waiting reminders only; one already sent is a 404. */
  cancelReminder(tripId: string, reminderId: string): Promise<Reminder>;
}

export interface TripChange {
  name?: string;
  description?: string | null;
  /** Calendar dates (YYYY-MM-DD); both are sent together. */
  startDate?: string;
  endDate?: string;
  /** Whole VND digits, or null to clear the budget. */
  budgetAmount?: string | null;
}

export const TRIP_TIMEZONE = 'Asia/Ho_Chi_Minh';

/** The API stores [start_at, end_at): the trip ends at midnight after its last day. */
export function tripRange(startDate: string, endDate: string, timeZone = TRIP_TIMEZONE) {
  const after = new Date(`${endDate}T00:00:00Z`);
  after.setUTCDate(after.getUTCDate() + 1);
  return {
    start_at: localTimestamp(startDate, '00:00', timeZone),
    end_at: localTimestamp(after.toISOString().slice(0, 10), '00:00', timeZone),
  };
}

export function createApiTripsRepository(): TripsRepository {
  return {
    async list({ cursor, limit = 20, lifecycle, overlaps, signal } = {}) {
      const { data } = await apiRequest<{ items: Trip[]; next_cursor: string | null }>('/trips', {
        query: {
          limit,
          cursor,
          lifecycle,
          ...(overlaps ? { overlaps_from: overlaps.from, overlaps_to: overlaps.to } : {}),
        },
        signal,
      });
      return { items: data.items, nextCursor: data.next_cursor };
    },
    async stats(signal) {
      return (await apiRequest<TripStats>('/me/trip-stats', { signal })).data;
    },
    async recap(tripId, signal) {
      return (await apiRequest<Recap>(`/trips/${encodeURIComponent(tripId)}/recap`, { signal }))
        .data;
    },
    async destinationDraft(tripId, signal) {
      return (
        await apiRequest<DestinationDraft>(
          `/trips/${encodeURIComponent(tripId)}/destination-draft`,
          { signal },
        )
      ).data;
    },
    async saveDestinationDraft(tripId, version, names) {
      return (
        await apiRequest<DestinationDraft>(
          `/trips/${encodeURIComponent(tripId)}/destination-draft`,
          {
            method: 'PUT',
            body: { expected_version: version, names },
          },
        )
      ).data;
    },
    async get(tripId, signal) {
      return (await apiRequest<Trip>(`/trips/${encodeURIComponent(tripId)}`, { signal })).data;
    },
    cover(tripId, signal) {
      return apiBlob(`/trips/${encodeURIComponent(tripId)}/cover`, { signal });
    },
    memberAvatar(tripId, memberId, signal) {
      return apiBlob(
        `/trips/${encodeURIComponent(tripId)}/members/${encodeURIComponent(memberId)}/avatar`,
        { signal },
      );
    },
    async members(tripId, signal) {
      const { data } = await apiRequest<{ items: Membership[] }>(
        `/trips/${encodeURIComponent(tripId)}/members`,
        { query: { limit: 50 }, signal },
      );
      return data.items;
    },
    async places(tripId, signal) {
      const { data } = await apiRequest<{ selected_locations: Place[] }>(
        `/trips/${encodeURIComponent(tripId)}/plan`,
        { signal },
      );
      return data.selected_locations;
    },
    async update(trip, change) {
      const range =
        change.startDate && change.endDate
          ? tripRange(change.startDate, change.endDate, trip.timezone)
          : {};
      const { data } = await apiRequest<Trip>(`/trips/${encodeURIComponent(trip.id)}`, {
        method: 'PATCH',
        idempotencyKey: newIdempotencyKey(),
        body: {
          expected_plan_version: trip.plan_version,
          expected_export_revision: trip.export_revision,
          ...(change.name !== undefined ? { name: change.name.trim() } : {}),
          ...(change.description !== undefined
            ? { description: change.description?.trim() || null }
            : {}),
          ...(change.budgetAmount !== undefined ? { budget_amount: change.budgetAmount } : {}),
          ...range,
        },
      });
      return data;
    },
    async uploadCover(tripId, file) {
      const form = new FormData();
      form.append('file', file);
      const { data } = await apiRequest<Trip>(`/trips/${encodeURIComponent(tripId)}/cover`, {
        method: 'POST',
        body: form,
      });
      return data;
    },
    async removeCover(tripId) {
      const { data } = await apiRequest<Trip>(`/trips/${encodeURIComponent(tripId)}/cover`, {
        method: 'DELETE',
      });
      return data;
    },
    async manage(trip, change, requestId) {
      const base = `/trips/${encodeURIComponent(trip.id)}`;
      const path =
        change.action === 'DELETE'
          ? base
          : `${base}/${{ ARCHIVE: 'archive', REOPEN: 'reopen', TRANSFER: 'ownership' }[change.action]}`;
      const { data } = await apiRequest<LifecycleResult>(path, {
        method: change.action === 'DELETE' ? 'DELETE' : 'POST',
        idempotencyKey: requestId,
        body: {
          reason: change.reason.trim(),
          expected_plan_version: trip.plan_version,
          expected_membership_revision: trip.membership_revision,
          expected_export_revision: trip.export_revision,
          ...(change.action === 'TRANSFER' ? { new_owner_member_id: change.newOwnerMemberId } : {}),
        },
      });
      return data;
    },
    planPdf(tripId, signal) {
      return apiBlob(`/trips/${encodeURIComponent(tripId)}/plan.pdf`, { signal });
    },
    async reminders(tripId, signal) {
      const { data, meta } = await apiRequest<Reminder[]>(
        `/trips/${encodeURIComponent(tripId)}/reminders`,
        { signal },
      );
      return {
        items: data,
        deliveryEnabled:
          typeof meta.delivery_enabled === 'boolean' ? meta.delivery_enabled : undefined,
      };
    },
    async createReminder(tripId, input, requestId) {
      const { data } = await apiRequest<Reminder>(
        `/trips/${encodeURIComponent(tripId)}/reminders`,
        {
          method: 'POST',
          idempotencyKey: requestId,
          body: {
            source_type: input.sourceType,
            source_id: input.sourceId,
            remind_at: input.remindAt,
          },
        },
      );
      return data;
    },
    async cancelReminder(tripId, reminderId) {
      const { data } = await apiRequest<Reminder>(
        `/trips/${encodeURIComponent(tripId)}/reminders/${encodeURIComponent(reminderId)}`,
        { method: 'DELETE' },
      );
      return data;
    },
    async create(input) {
      const requestId = input.requestId ?? newIdempotencyKey();
      const { data } = await apiRequest<Trip>('/trips', {
        method: 'POST',
        idempotencyKey: requestId,
        body: {
          name: input.name.trim(),
          ...(input.description?.trim() ? { description: input.description.trim() } : {}),
          ...tripRange(input.startDate, input.endDate, input.timezone),
          timezone: input.timezone ?? TRIP_TIMEZONE,
          client_request_id: requestId,
          ...(input.pendingDestinations?.length
            ? { pending_destinations: input.pendingDestinations }
            : {}),
          ...(input.budgetAmount ? { budget_amount: input.budgetAmount } : {}),
        },
      });
      return data;
    },
  };
}
