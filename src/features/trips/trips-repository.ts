import type { components } from '@/lib/api/generated/trip-core';
import { apiRequest, newIdempotencyKey } from '@/lib/api/client';

export type Trip = components['schemas']['Trip'];
export interface TripPage {
  items: Trip[];
  nextCursor: string | null;
}
export interface CreateTripInput {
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

export interface TripsRepository {
  list(options?: { cursor?: string; limit?: number; signal?: AbortSignal }): Promise<TripPage>;
  get(tripId: string, signal?: AbortSignal): Promise<Trip>;
  create(input: CreateTripInput): Promise<Trip>;
}

export const TRIP_TIMEZONE = 'Asia/Ho_Chi_Minh';

/** The API stores [start_at, end_at): the trip ends at midnight after its last day. */
export function tripRange(startDate: string, endDate: string) {
  const after = new Date(`${endDate}T00:00:00Z`);
  after.setUTCDate(after.getUTCDate() + 1);
  return {
    start_at: `${startDate}T00:00:00+07:00`,
    end_at: `${after.toISOString().slice(0, 10)}T00:00:00+07:00`,
  };
}

export function createApiTripsRepository(): TripsRepository {
  return {
    async list({ cursor, limit = 20, signal } = {}) {
      const { data } = await apiRequest<{ items: Trip[]; next_cursor: string | null }>('/trips', {
        query: { limit, cursor },
        signal,
      });
      return { items: data.items, nextCursor: data.next_cursor };
    },
    async get(tripId, signal) {
      return (await apiRequest<Trip>(`/trips/${encodeURIComponent(tripId)}`, { signal })).data;
    },
    async create(input) {
      const requestId = input.requestId ?? newIdempotencyKey();
      const { data } = await apiRequest<Trip>('/trips', {
        method: 'POST',
        idempotencyKey: requestId,
        body: {
          name: input.name.trim(),
          ...(input.description?.trim() ? { description: input.description.trim() } : {}),
          ...tripRange(input.startDate, input.endDate),
          timezone: input.timezone ?? TRIP_TIMEZONE,
          client_request_id: requestId,
          ...(input.budgetAmount ? { budget_amount: input.budgetAmount } : {}),
        },
      });
      return data;
    },
  };
}
