import type { PlanConflicts } from './conflict-model';
import type { components as PlanComponents } from '@/lib/api/generated/plan';
import type { components as PlacesComponents } from '@/lib/api/generated/places';
import type { components as RouteComponents } from '@/lib/api/generated/travel-route';
import { apiRequest, newIdempotencyKey } from '@/lib/api/client';

export type Plan = PlanComponents['schemas']['Plan'];
export type Activity = PlanComponents['schemas']['Activity'];
export type Location = PlanComponents['schemas']['Location'];
export type PackingItem = PlanComponents['schemas']['PackingItem'];
export type PlaceResult = PlacesComponents['schemas']['Place'];
export type RouteLeg = NonNullable<RouteComponents['schemas']['RouteResponse']['data']>;
/** Map exploration groups offered in the UI (the API has more). */
export type ExploreCategory = 'tourism' | 'restaurant' | 'cafe' | 'accommodation';
/** Map frame [west, south, east, north]; the API refuses frames over 2 degrees a side. */
export type BBox = [number, number, number, number];
export const MAX_BBOX_SPAN = 2;

export interface Coordinate {
  latitude: number;
  longitude: number;
}

export interface NewActivity {
  title: string;
  activityType: string;
  /** Calendar date (YYYY-MM-DD) in the trip time zone. */
  scheduledDate: string | null;
  /** Instants; both set for a timed activity, both null for a day-only one. */
  startsAt: string | null;
  endsAt: string | null;
  selectedLocationId: string | null;
  /** Index in the trip-wide activity order; the current count appends. */
  position: number;
}

export interface NewPackingItem {
  name: string;
  /** Decimal string, e.g. "1" or "2.5". */
  quantity: string;
  category: string | null;
  /** Trip membership id (not user id) of who brings it. */
  assignedMemberId: string | null;
}
export type PackingChange = Partial<{
  name: string;
  quantity: string;
  category: string | null;
  assignedMemberId: string | null;
}>;

/** Every Plan write carries the version it was based on; a 409 means someone else saved first. */
export interface PlanRepository {
  get(tripId: string, signal?: AbortSignal): Promise<Plan>;
  /** Advisory schedule conflicts (overlaps, tight transfers, long days); never blocks a write. */
  conflicts(tripId: string, signal?: AbortSignal): Promise<PlanConflicts>;
  createActivity(tripId: string, version: number, input: NewActivity): Promise<Activity>;
  deleteActivity(tripId: string, version: number, activityId: string): Promise<void>;
  setCompletion(
    tripId: string,
    version: number,
    activityId: string,
    status: Activity['status'],
  ): Promise<Activity>;
  searchPlaces(
    tripId: string,
    query: { q: string; near?: Coordinate },
    signal?: AbortSignal,
  ): Promise<PlaceResult[]>;
  /** Catalogue places inside a map frame (up to 150, best first); never calls Geoapify. */
  explorePlaces(
    tripId: string,
    query: { bbox: BBox; category: ExploreCategory },
    signal?: AbortSignal,
  ): Promise<PlaceResult[]>;
  /** Adds a search result to the trip's selected locations. */
  selectPlace(tripId: string, version: number, selectionToken: string): Promise<void>;
  removeLocation(tripId: string, version: number, locationId: string): Promise<void>;
  /** Packing writes resolve to the Plan version they produced, so batches can chain. */
  createPacking(tripId: string, version: number, input: NewPackingItem): Promise<number>;
  updatePacking(
    tripId: string,
    version: number,
    itemId: string,
    change: PackingChange,
  ): Promise<number>;
  deletePacking(tripId: string, version: number, itemId: string): Promise<number>;
  setPacked(tripId: string, version: number, itemId: string, packed: boolean): Promise<number>;
  /** Driving leg between two points; null when no road route exists. */
  route(from: Coordinate, to: Coordinate, signal?: AbortSignal): Promise<RouteLeg | null>;
}

const tripPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}`;

export function createApiPlanRepository(): PlanRepository {
  return {
    async get(tripId, signal) {
      return (await apiRequest<Plan>(`${tripPath(tripId)}/plan`, { signal })).data;
    },
    async conflicts(tripId, signal) {
      return (await apiRequest<PlanConflicts>(`${tripPath(tripId)}/plan/conflicts`, { signal }))
        .data;
    },
    async createActivity(tripId, version, input) {
      const { data } = await apiRequest<Activity>(`${tripPath(tripId)}/activities`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: {
          expected_plan_version: version,
          title: input.title.trim(),
          activity_type: input.activityType,
          position: input.position,
          scheduled_date: input.scheduledDate,
          starts_at: input.startsAt,
          ends_at: input.endsAt,
          selected_location_id: input.selectedLocationId,
        },
      });
      return data;
    },
    async deleteActivity(tripId, version, activityId) {
      await apiRequest(`${tripPath(tripId)}/activities/${encodeURIComponent(activityId)}`, {
        method: 'DELETE',
        idempotencyKey: newIdempotencyKey(),
        body: { expected_plan_version: version, confirmed: true },
      });
    },
    async setCompletion(tripId, version, activityId, status) {
      const { data } = await apiRequest<Activity>(
        `${tripPath(tripId)}/activities/${encodeURIComponent(activityId)}/completion`,
        {
          method: 'PATCH',
          idempotencyKey: newIdempotencyKey(),
          body: { expected_plan_version: version, status },
        },
      );
      return data;
    },
    async explorePlaces(tripId, { bbox, category }, signal) {
      const { data } = await apiRequest<PlaceResult[]>(`${tripPath(tripId)}/places/search`, {
        query: { bbox: bbox.map((value) => value.toFixed(5)).join(','), category, limit: 150 },
        signal,
      });
      return data;
    },
    async searchPlaces(tripId, { q, near }, signal) {
      const { data } = await apiRequest<PlaceResult[]>(`${tripPath(tripId)}/places/search`, {
        query: {
          q,
          category: 'all',
          limit: 8,
          latitude: near?.latitude,
          longitude: near?.longitude,
        },
        signal,
      });
      return data;
    },
    async selectPlace(tripId, version, selectionToken) {
      await apiRequest(`${tripPath(tripId)}/selected-locations`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: { expected_plan_version: version, selection_token: selectionToken },
      });
    },
    async removeLocation(tripId, version, locationId) {
      await apiRequest(`${tripPath(tripId)}/selected-locations/${encodeURIComponent(locationId)}`, {
        method: 'DELETE',
        idempotencyKey: newIdempotencyKey(),
        body: { expected_plan_version: version },
      });
    },
    async createPacking(tripId, version, input) {
      const { data } = await apiRequest<PackingItem>(`${tripPath(tripId)}/packing-items`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: {
          expected_plan_version: version,
          name: input.name.trim(),
          quantity: input.quantity,
          category: input.category,
          assigned_member_id: input.assignedMemberId,
        },
      });
      return data.plan_version;
    },
    async updatePacking(tripId, version, itemId, change) {
      const { data } = await apiRequest<PackingItem>(
        `${tripPath(tripId)}/packing-items/${encodeURIComponent(itemId)}`,
        {
          method: 'PATCH',
          idempotencyKey: newIdempotencyKey(),
          body: {
            expected_plan_version: version,
            ...(change.name !== undefined ? { name: change.name.trim() } : {}),
            ...(change.quantity !== undefined ? { quantity: change.quantity } : {}),
            ...(change.category !== undefined ? { category: change.category } : {}),
            ...(change.assignedMemberId !== undefined
              ? { assigned_member_id: change.assignedMemberId }
              : {}),
          },
        },
      );
      return data.plan_version;
    },
    async deletePacking(tripId, version, itemId) {
      const { data } = await apiRequest<{ plan_version: number }>(
        `${tripPath(tripId)}/packing-items/${encodeURIComponent(itemId)}`,
        {
          method: 'DELETE',
          idempotencyKey: newIdempotencyKey(),
          body: { expected_plan_version: version },
        },
      );
      return data.plan_version;
    },
    async setPacked(tripId, version, itemId, packed) {
      const { data } = await apiRequest<PackingItem>(
        `${tripPath(tripId)}/packing-items/${encodeURIComponent(itemId)}/completion`,
        {
          method: 'PATCH',
          idempotencyKey: newIdempotencyKey(),
          body: { expected_plan_version: version, status: packed ? 'COMPLETED' : 'TODO' },
        },
      );
      return data.plan_version;
    },
    async route(from, to, signal) {
      const { data } = await apiRequest<RouteLeg | null>('/travel/route', {
        method: 'POST',
        body: { mode: 'DRIVING', coordinates: [from, to] },
        signal,
      });
      return data;
    },
  };
}
