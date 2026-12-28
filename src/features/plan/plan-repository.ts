import type { PlanConflicts } from './conflict-model';
import { readSuggestions, type SuggestionKind, type Suggestions } from './suggestions-model';
import type { components as PlanComponents } from '@/lib/api/generated/plan';
import type { components as PlacesComponents } from '@/lib/api/generated/places';
import type { components as RouteComponents } from '@/lib/api/generated/travel-route';
import {
  ApiError,
  apiBlob,
  apiRequest,
  isApiError,
  newIdempotencyKey,
  type QueryValue,
} from '@/lib/api/client';

export type Plan = PlanComponents['schemas']['Plan'];
export type Activity = PlanComponents['schemas']['Activity'];
export type Location = PlanComponents['schemas']['Location'];
export type PackingItem = PlanComponents['schemas']['PackingItem'];
export type DressCode = PlanComponents['schemas']['DressCode'];
export type DressScope = DressCode['scope_type'];
export type PlaceResult = PlacesComponents['schemas']['Place'];
export type RouteLeg = NonNullable<RouteComponents['schemas']['RouteResponse']['data']>;
export type RouteMode = RouteComponents['schemas']['RouteRequest']['mode'];
export const ROUTE_MODES: RouteMode[] = ['DRIVING', 'WALKING', 'CYCLING'];
type RouteMeta = RouteComponents['schemas']['RouteResponse']['meta'];

export interface RouteCredit {
  text: string;
  url: string | null;
}
export interface RouteResult {
  /** Null when the route service found no way between the points for this mode. */
  leg: RouteLeg | null;
  /** Credits to show with the route (OpenStreetMap data and a fix-the-map link). */
  credits: RouteCredit[];
  /** An expired cached route, returned while the route service is down. */
  stale: boolean;
  /** Only present when the upstream explicitly marks the road as simulated. */
  isMock?: boolean;
  /** Driving durations come from the car profile, without live traffic. */
  carEstimate: boolean;
}
/** Map exploration groups offered in the UI (the API has more). */
export type ExploreCategory = 'all' | 'tourism' | 'restaurant' | 'cafe' | 'accommodation';
/** Map frame [west, south, east, north]; browsing without a name is limited to 2 degrees. */
export type BBox = [number, number, number, number];
export const MAX_BBOX_SPAN = 2;
export const EXPLORE_LIMIT = 10;

export type PlaceQuery = { q: string; near?: Coordinate; nationwide?: boolean; cursor?: string };
type SearchMeta = PlacesComponents['schemas']['SearchResponse']['meta'];
export interface PlacePage {
  items: PlaceResult[];
  meta: {
    status: PlacesComponents['schemas']['SearchResponse']['meta']['status'];
    warnings: string[];
    stale: boolean;
    bbox_truncated: boolean;
    scope?: string;
    widened?: boolean;
    area?: NonNullable<SearchMeta['search_area']>['kind'];
    nextCursor?: string;
    suggestions?: SearchMeta['suggestions'];
  };
}

/** Provider identity is scoped. Two branches can share exactly the same display name. */
export function isSelectedPlace(locations: readonly Location[], place: PlaceResult) {
  return locations.some(
    (item) => item.provider === place.provider && item.provider_place_id === place.id,
  );
}

/** Validate the actual wire values. A rounded zero-area box must never reach the gateway. */
export function serializedFrame(bbox: BBox | null, named = false): string | null {
  if (!bbox || !bbox.every(Number.isFinite)) return null;
  const wire = bbox.map((value) => value.toFixed(8));
  const [west, south, east, north] = wire.map(Number) as BBox;
  if (
    west < -180 ||
    east > 180 ||
    south < -90 ||
    north > 90 ||
    west >= east ||
    south >= north ||
    (!named && (east - west > MAX_BBOX_SPAN || north - south > MAX_BBOX_SPAN))
  )
    return null;
  return wire.join(',');
}

export interface Coordinate {
  latitude: number;
  longitude: number;
}

export interface NewActivity {
  title: string;
  activityType: string;
  description?: string | null;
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
  dueAt?: string | null;
  /** Decimal string, e.g. "1" or "2.5". */
  quantity: string;
  unit?: string | null;
  note?: string | null;
  category: string | null;
  /** Trip membership id (not user id) of who brings it. */
  assignedMemberId: string | null;
  additionalMemberIds?: string[];
}
export type PackingChange = Partial<{
  name: string;
  dueAt: string | null;
  quantity: string;
  category: string | null;
  assignedMemberId: string | null;
  additionalMemberIds: string[];
}>;

/**
 * Omitted fields keep their value; null clears. A timed activity sends both instants (the server
 * clears its calendar date); a day-only one sends its date and null instants.
 */
export type ActivityChange = Partial<{
  title: string;
  activityType: string;
  position: number;
  scheduledDate: string | null;
  startsAt: string | null;
  endsAt: string | null;
  selectedLocationId: string | null;
  description: string | null;
}>;

/** A place the user pins by hand; degrees as decimal strings (at most six decimals). */
export interface PinInput {
  name: string;
  address: string | null;
  latitude: string;
  longitude: string;
}

/** A place written down without a spot on the map has no coordinates. */
export type NewPin = Omit<PinInput, 'latitude' | 'longitude'> & {
  latitude: string | null;
  longitude: string | null;
};

export interface DressCodeInput {
  /** Exactly one scope: TRIP (no day, no activity), DAY (planDate) or ACTIVITY (activityId). */
  scopeType: DressScope;
  planDate: string | null;
  activityId: string | null;
  label: string;
  description: string | null;
  /** An uploaded image to attach; null removes the current one; leave out to keep it. */
  referenceImageId?: string | null;
}

/** Every Plan write carries the version it was based on; a 409 means someone else saved first. */
export interface PlanRepository {
  get(tripId: string, signal?: AbortSignal): Promise<Plan>;
  /** Advisory schedule conflicts (overlaps, tight transfers, long days); never blocks a write. */
  conflicts(tripId: string, signal?: AbortSignal, mode?: RouteMode): Promise<PlanConflicts>;
  createActivity(tripId: string, version: number, input: NewActivity): Promise<Activity>;
  updateActivity(
    tripId: string,
    version: number,
    activityId: string,
    change: ActivityChange,
  ): Promise<Activity>;
  /**
   * Saves the whole Plan order (every activity id). On each day whose order changes the server
   * clears the times of activities that would start before an earlier one (see `clearedTimes`).
   */
  reorderActivities(tripId: string, version: number, activityIds: string[]): Promise<number>;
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
  searchPlacePage(tripId: string, query: PlaceQuery, signal?: AbortSignal): Promise<PlacePage>;
  getPlace(tripId: string, placeId: string, signal?: AbortSignal): Promise<PlaceResult>;
  /** At most ten suggestions. Saved stops are always read from the full Plan. */
  explorePlaces(
    tripId: string,
    query: {
      /** null searches by name independently of the camera. */
      bbox: BBox | null;
      near?: Coordinate;
      category: ExploreCategory;
      q?: string;
      cursor?: string;
      exclude?: string[];
    },
    signal?: AbortSignal,
  ): Promise<PlacePage>;
  /** Adds a search result to the trip's selected locations. */
  selectPlace(tripId: string, version: number, selectionToken: string): Promise<void>;
  /** Adds a place pinned by hand (source MANUAL). */
  createPin(tripId: string, version: number, input: NewPin): Promise<Location>;
  updatePin(
    tripId: string,
    version: number,
    locationId: string,
    change: Partial<PinInput>,
  ): Promise<Location>;
  removeLocation(tripId: string, version: number, locationId: string): Promise<void>;
  /** Saves the route order: every selected location id, once. Returns the new Plan version. */
  reorderLocations(tripId: string, version: number, locationIds: string[]): Promise<number>;
  /** Packing writes resolve to the Plan version they produced, so batches can chain. */
  createPacking(tripId: string, version: number, input: NewPackingItem): Promise<number>;
  createPackingBatch(tripId: string, version: number, items: NewPackingItem[]): Promise<number>;
  updatePacking(
    tripId: string,
    version: number,
    itemId: string,
    change: PackingChange,
  ): Promise<number>;
  deletePacking(tripId: string, version: number, itemId: string): Promise<number>;
  setPacked(tripId: string, version: number, itemId: string, packed: boolean): Promise<number>;
  /** A route through 2–25 points inside Vietnam by car, on foot or by bicycle. */
  route(points: Coordinate[], mode: RouteMode, signal?: AbortSignal): Promise<RouteResult>;
  createDressCode(tripId: string, version: number, input: DressCodeInput): Promise<DressCode>;
  updateDressCode(
    tripId: string,
    version: number,
    dressCodeId: string,
    change: Partial<DressCodeInput>,
  ): Promise<DressCode>;
  deleteDressCode(tripId: string, version: number, dressCodeId: string): Promise<number>;
  /** Stages a JPEG/PNG (up to 2 MiB) and returns its id; the Plan changes only once attached. */
  uploadDressCodeImage(tripId: string, file: File): Promise<string>;
  /** The attached reference image (private JPEG), for current members only. */
  dressCodeImage(tripId: string, dressCodeId: string, signal?: AbortSignal): Promise<Blob>;
  /** Packing or dress code suggestions for the whole trip or one day; never changes the Plan. */
  suggest(
    tripId: string,
    request: { kind: SuggestionKind; date: string | null },
    signal?: AbortSignal,
  ): Promise<Suggestions>;
  /** Writes the chosen suggestions; 409 when the Plan changed since the preview or it expired. */
  applySuggestions(
    tripId: string,
    version: number,
    suggestionsId: string,
    itemIds: string[],
  ): Promise<Suggestions>;
  ignoreSuggestions(tripId: string, suggestionsId: string): Promise<Suggestions>;
}

function activityBody(change: ActivityChange) {
  return {
    ...(change.activityType !== undefined ? { activity_type: change.activityType } : {}),
    ...(change.position !== undefined ? { position: change.position } : {}),
    ...(change.title !== undefined ? { title: change.title.trim() } : {}),
    ...(change.scheduledDate !== undefined ? { scheduled_date: change.scheduledDate } : {}),
    ...(change.startsAt !== undefined ? { starts_at: change.startsAt } : {}),
    ...(change.endsAt !== undefined ? { ends_at: change.endsAt } : {}),
    ...(change.selectedLocationId !== undefined
      ? { selected_location_id: change.selectedLocationId }
      : {}),
    ...(change.description !== undefined
      ? { description: change.description?.trim() || null }
      : {}),
  };
}

function pinBody(change: Partial<NewPin>) {
  return {
    ...(change.name !== undefined ? { name: change.name.trim() } : {}),
    ...(change.address !== undefined ? { address: change.address?.trim() || null } : {}),
    ...(change.latitude !== undefined ? { latitude: change.latitude } : {}),
    ...(change.longitude !== undefined ? { longitude: change.longitude } : {}),
  };
}

function dressBody(change: Partial<DressCodeInput>) {
  return {
    ...(change.scopeType !== undefined ? { scope_type: change.scopeType } : {}),
    ...(change.planDate !== undefined ? { plan_date: change.planDate } : {}),
    ...(change.activityId !== undefined ? { activity_id: change.activityId } : {}),
    ...(change.label !== undefined ? { label: change.label.trim() } : {}),
    ...(change.description !== undefined
      ? { description: change.description?.trim() || null }
      : {}),
    ...(change.referenceImageId !== undefined
      ? { reference_image_id: change.referenceImageId }
      : {}),
  };
}

function routeResult(data: RouteLeg | null, meta: Partial<RouteMeta>): RouteResult {
  return {
    leg: data ?? null,
    credits: (Array.isArray(meta.attribution) ? meta.attribution : []).flatMap((credit) =>
      typeof credit?.text === 'string' && credit.text.trim()
        ? [{ text: credit.text, url: credit.url?.startsWith('https://') ? credit.url : null }]
        : [],
    ),
    stale: meta.stale === true,
    ...(meta.is_mock ? { isMock: true } : {}),
    carEstimate: Array.isArray(meta.warnings) && meta.warnings.includes('ESTIMATED_BY_CAR_PROFILE'),
  };
}

const tripPath = (tripId: string) => `/trips/${encodeURIComponent(tripId)}`;

async function loadPlaces(
  tripId: string,
  query: Record<string, QueryValue>,
  limit: number,
  signal?: AbortSignal,
): Promise<PlacePage> {
  const { data, meta } = await apiRequest<PlaceResult[]>(`${tripPath(tripId)}/places/search`, {
    query: { ...query, limit },
    signal,
  }).catch((error: unknown) => {
    // Older gateways reject unknown query parameters. Never retry without the requested scope.
    if (isApiError(error, 'VALIDATION_FAILED') && (query.cursor || error.details)) throw error;
    if (query.scope && isApiError(error, 'VALIDATION_FAILED') && error.status === 400) {
      throw new ApiError({
        status: 503,
        code: 'PLACES_SCOPE_UNSUPPORTED',
        correlationId: error.correlationId,
      });
    }
    throw error;
  });
  if (query.scope && meta.scope !== query.scope) {
    throw new ApiError({ status: 503, code: 'PLACES_SCOPE_UNSUPPORTED' });
  }
  const status = meta.status === 'SUCCESS' || meta.status === 'NO_RESULT' ? meta.status : 'ERROR';
  return {
    items: status === 'SUCCESS' ? data.slice(0, limit) : [],
    meta: {
      status,
      warnings: Array.isArray(meta.warnings)
        ? meta.warnings.filter((v): v is string => typeof v === 'string')
        : [],
      stale: meta.stale === true,
      bbox_truncated: meta.bbox_truncated === true || data.length > limit,
      ...(typeof meta.scope === 'string' ? { scope: meta.scope } : {}),
      ...(meta.search_area &&
      typeof meta.search_area === 'object' &&
      'kind' in meta.search_area &&
      (meta.search_area.kind === 'FRAME' ||
        meta.search_area.kind === 'AROUND' ||
        meta.search_area.kind === 'NATIONWIDE')
        ? { area: meta.search_area.kind }
        : {}),
      ...(typeof meta.next_cursor === 'string' && /^[\w-]{1,64}$/.test(meta.next_cursor)
        ? { nextCursor: meta.next_cursor }
        : {}),
      ...(meta.search_area &&
      typeof meta.search_area === 'object' &&
      'widened' in meta.search_area &&
      meta.search_area.widened === true
        ? { widened: true }
        : {}),
      ...(Array.isArray(meta.suggestions)
        ? {
            suggestions: meta.suggestions.filter(
              (item) => item && typeof item === 'object',
            ) as SearchMeta['suggestions'],
          }
        : {}),
    },
  };
}

function searchPlacePage(
  tripId: string,
  { q, near, nationwide, cursor }: PlaceQuery,
  signal?: AbortSignal,
) {
  return loadPlaces(
    tripId,
    {
      q: q.trim(),
      category: 'all',
      cursor,
      ...(nationwide
        ? { scope: 'nationwide' }
        : { latitude: near?.latitude, longitude: near?.longitude }),
    },
    8,
    signal,
  );
}

export function createApiPlanRepository(): PlanRepository {
  return {
    async get(tripId, signal) {
      return (await apiRequest<Plan>(`${tripPath(tripId)}/plan`, { signal })).data;
    },
    async conflicts(tripId, signal, mode) {
      const read = async (query?: { travel_mode: RouteMode }) =>
        (
          await apiRequest<PlanConflicts>(`${tripPath(tripId)}/plan/conflicts`, {
            signal,
            ...(query && { query }),
          })
        ).data;
      // By car is what the server checks anyway, and a Gateway from before the choice of travel
      // mode refuses the parameter: there the check goes by car instead of not at all.
      if (!mode || mode === 'DRIVING') return read();
      return read({ travel_mode: mode }).catch((error: unknown) => {
        if (isApiError(error, 'VALIDATION_FAILED') && error.status === 400) return read();
        throw error;
      });
    },
    async createActivity(tripId, version, input) {
      const { data } = await apiRequest<Activity>(`${tripPath(tripId)}/activities`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: {
          expected_plan_version: version,
          title: input.title.trim(),
          activity_type: input.activityType,
          ...(input.description !== undefined
            ? { description: input.description?.trim() || null }
            : {}),
          position: input.position,
          scheduled_date: input.scheduledDate,
          starts_at: input.startsAt,
          ends_at: input.endsAt,
          selected_location_id: input.selectedLocationId,
        },
      });
      return data;
    },
    async updateActivity(tripId, version, activityId, change) {
      const { data } = await apiRequest<Activity>(
        `${tripPath(tripId)}/activities/${encodeURIComponent(activityId)}`,
        {
          method: 'PATCH',
          idempotencyKey: newIdempotencyKey(),
          body: { expected_plan_version: version, ...activityBody(change) },
        },
      );
      return data;
    },
    async reorderActivities(tripId, version, activityIds) {
      const { data } = await apiRequest<{ plan_version: number }>(
        `${tripPath(tripId)}/activities/order`,
        {
          method: 'PUT',
          idempotencyKey: newIdempotencyKey(),
          body: { expected_plan_version: version, activity_ids: activityIds },
        },
      );
      return data.plan_version;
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
    async getPlace(tripId, placeId, signal) {
      return (
        await apiRequest<PlaceResult>(`${tripPath(tripId)}/places/${encodeURIComponent(placeId)}`, {
          signal,
        })
      ).data;
    },
    async explorePlaces(tripId, { bbox, category, q, cursor, exclude, near }, signal) {
      const keyword = q?.trim();
      const frame = serializedFrame(bbox, Boolean(keyword));
      if (!frame && (bbox || !keyword)) throw new ApiError({ status: 400, code: 'INVALID_BBOX' });
      return loadPlaces(
        tripId,
        {
          ...(frame
            ? { bbox: frame, ...(keyword ? { scope: 'viewport' } : {}) }
            : near
              ? { latitude: near.latitude, longitude: near.longitude }
              : { scope: 'nationwide' }),
          cursor,
          exclude: exclude?.length ? exclude.join(',') : undefined,
          category,
          ...(keyword ? { q: keyword } : {}),
        },
        EXPLORE_LIMIT,
        signal,
      );
    },
    searchPlacePage,
    async searchPlaces(tripId, query, signal) {
      return (await searchPlacePage(tripId, query, signal)).items;
    },
    async selectPlace(tripId, version, selectionToken) {
      await apiRequest(`${tripPath(tripId)}/selected-locations`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: { expected_plan_version: version, selection_token: selectionToken },
      });
    },
    async createPin(tripId, version, input) {
      const { data } = await apiRequest<Location>(`${tripPath(tripId)}/selected-locations`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: { expected_plan_version: version, ...pinBody(input) },
      });
      return data;
    },
    async updatePin(tripId, version, locationId, change) {
      const { data } = await apiRequest<Location>(
        `${tripPath(tripId)}/selected-locations/${encodeURIComponent(locationId)}`,
        {
          method: 'PATCH',
          idempotencyKey: newIdempotencyKey(),
          body: { expected_plan_version: version, ...pinBody(change) },
        },
      );
      return data;
    },
    async removeLocation(tripId, version, locationId) {
      await apiRequest(`${tripPath(tripId)}/selected-locations/${encodeURIComponent(locationId)}`, {
        method: 'DELETE',
        idempotencyKey: newIdempotencyKey(),
        body: { expected_plan_version: version },
      });
    },
    async reorderLocations(tripId, version, locationIds) {
      const { data } = await apiRequest<{ plan_version: number }>(
        `${tripPath(tripId)}/selected-locations/order`,
        {
          method: 'PUT',
          idempotencyKey: newIdempotencyKey(),
          body: { expected_plan_version: version, location_ids: locationIds },
        },
      );
      return data.plan_version;
    },
    async createPackingBatch(tripId, version, items) {
      const { data } = await apiRequest<{ plan_version: number }>(
        `${tripPath(tripId)}/packing-items/batch`,
        {
          method: 'POST',
          idempotencyKey: newIdempotencyKey(),
          body: {
            expected_plan_version: version,
            items: items.map(
              ({ name, quantity, unit, note, category, assignedMemberId, dueAt }) => ({
                name: name.trim(),
                quantity,
                ...(unit !== undefined ? { unit } : {}),
                ...(note !== undefined ? { note } : {}),
                category,
                ...(dueAt !== undefined ? { due_at: dueAt } : {}),
                assigned_member_id: assignedMemberId,
              }),
            ),
          },
        },
      );
      return data.plan_version;
    },
    async createPacking(tripId, version, input) {
      const { data } = await apiRequest<PackingItem>(`${tripPath(tripId)}/packing-items`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: {
          expected_plan_version: version,
          name: input.name.trim(),
          quantity: input.quantity,
          ...(input.unit !== undefined ? { unit: input.unit } : {}),
          ...(input.note !== undefined ? { note: input.note } : {}),
          category: input.category,
          assigned_member_id: input.assignedMemberId,
          additional_member_ids: input.additionalMemberIds,
          ...(input.dueAt !== undefined ? { due_at: input.dueAt } : {}),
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
            ...(change.dueAt !== undefined ? { due_at: change.dueAt } : {}),
            additional_member_ids: change.additionalMemberIds,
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
    async route(points, mode, signal) {
      const { data, meta } = await apiRequest<RouteLeg | null>('/travel/route', {
        method: 'POST',
        body: { mode, coordinates: points },
        signal,
      });
      return routeResult(data, meta as Partial<RouteMeta>);
    },
    async createDressCode(tripId, version, input) {
      const { data } = await apiRequest<DressCode>(`${tripPath(tripId)}/dress-codes`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: { expected_plan_version: version, ...dressBody(input) },
      });
      return data;
    },
    async updateDressCode(tripId, version, dressCodeId, change) {
      const { data } = await apiRequest<DressCode>(
        `${tripPath(tripId)}/dress-codes/${encodeURIComponent(dressCodeId)}`,
        {
          method: 'PATCH',
          idempotencyKey: newIdempotencyKey(),
          body: { expected_plan_version: version, ...dressBody(change) },
        },
      );
      return data;
    },
    async deleteDressCode(tripId, version, dressCodeId) {
      const { data } = await apiRequest<{ plan_version: number }>(
        `${tripPath(tripId)}/dress-codes/${encodeURIComponent(dressCodeId)}`,
        {
          method: 'DELETE',
          idempotencyKey: newIdempotencyKey(),
          body: { expected_plan_version: version },
        },
      );
      return data.plan_version;
    },
    async uploadDressCodeImage(tripId, file) {
      const form = new FormData();
      form.append('file', file, file.name);
      // The response holds only the staged image id, its MIME type and size.
      const { data } = await apiRequest<{ image_id: string }>(
        `${tripPath(tripId)}/dress-code-images`,
        { method: 'POST', body: form },
      );
      return data.image_id;
    },
    dressCodeImage(tripId, dressCodeId, signal) {
      return apiBlob(
        `${tripPath(tripId)}/dress-codes/${encodeURIComponent(dressCodeId)}/reference-image`,
        { signal },
      );
    },
    async suggest(tripId, { kind, date }, signal) {
      const { data } = await apiRequest<unknown>(`${tripPath(tripId)}/recommendations`, {
        method: 'POST',
        body: { type: kind, ...(date ? { date } : {}) },
        signal,
      });
      return readSuggestions(data);
    },
    async applySuggestions(_tripId, version, suggestionsId, itemIds) {
      const { data } = await apiRequest<unknown>(
        `/recommendations/${encodeURIComponent(suggestionsId)}/apply`,
        {
          method: 'POST',
          idempotencyKey: newIdempotencyKey(),
          body: { item_ids: itemIds, expected_plan_version: version },
        },
      );
      return readSuggestions(data);
    },
    async ignoreSuggestions(_tripId, suggestionsId) {
      const { data } = await apiRequest<unknown>(
        `/recommendations/${encodeURIComponent(suggestionsId)}/ignore`,
        { method: 'POST', body: {} },
      );
      return readSuggestions(data);
    },
  };
}
