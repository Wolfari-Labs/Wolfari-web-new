import type { components } from '@/lib/api/generated/price-watch';
import { apiRequest } from '@/lib/api/client';

export type Capabilities = components['schemas']['Capabilities'];
export type PriceWatch = components['schemas']['PriceWatch'];
export type Observation = components['schemas']['Observation'];
export type PriceWatchWrite = components['schemas']['PriceWatchWrite'];
export type PriceWatchPatch = components['schemas']['PriceWatchPatch'];
export type Provider = Capabilities['provider'];
export type JourneyType = PriceWatchWrite['journey_type'];
export type CabinClass = NonNullable<PriceWatchWrite['cabin_class']>;
export type WatchStatus = PriceWatch['status'];
export type CheckStatus = NonNullable<
  components['schemas']['ObservationPageResponse']['meta']['last_check_status']
>;

export const PROVIDERS: Provider[] = [
  'SEARCHAPI_GOOGLE_FLIGHTS',
  'TRAVELPAYOUTS_CACHE',
  'MOCK_FLIGHT',
];
export const JOURNEY_TYPES: JourneyType[] = ['ONE_WAY', 'ROUND_TRIP'];
export const CABIN_CLASSES: CabinClass[] = ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'];

export interface WatchPage {
  items: PriceWatch[];
  nextCursor: string | null;
}

/** State of the price source for the watch's query, read with each observation page. */
export interface CheckState {
  /** Prices exist and the most recent provider check failed. */
  stale: boolean;
  /** Safe provider error code, or null after a successful check. */
  lastError: string | null;
  lastCheckedAt: string | null;
  nextCheckAt: string | null;
  lastCheckStatus: CheckStatus | null;
}

export interface ObservationPage {
  /** Newest first. */
  items: Observation[];
  nextCursor: string | null;
  check: CheckState;
}

export type WatchCommand = 'pause' | 'resume' | 'stop';

/**
 * Flight fare watches of a trip (API133–139). Prices are reference fares in VND from the
 * configured source; Wolfari does not sell tickets. Every change after create carries the
 * watch's `version`; a 409 VERSION_CONFLICT means it changed elsewhere.
 */
export interface PriceWatchRepository {
  /** The source new watches use and what it can compare. */
  capabilities(signal?: AbortSignal): Promise<Capabilities>;
  list(tripId: string, cursor: string | null, signal?: AbortSignal): Promise<WatchPage>;
  observations(
    watchId: string,
    cursor: string | null,
    signal?: AbortSignal,
  ): Promise<ObservationPage>;
  /** Reuse `idempotencyKey` when retrying the same request after an unknown outcome. */
  create(tripId: string, input: PriceWatchWrite, idempotencyKey: string): Promise<PriceWatch>;
  update(watch: PriceWatch, patch: Omit<PriceWatchPatch, 'expected_version'>): Promise<PriceWatch>;
  command(watch: PriceWatch, command: WatchCommand): Promise<PriceWatch>;
}

/** Watches per page; observations per page (the API allows up to 100). */
export const WATCH_PAGE = 50;
export const OBSERVATION_PAGE = 100;

const enc = encodeURIComponent;
const text = (value: unknown) => (typeof value === 'string' ? value : null);

export function createApiPriceWatchRepository(): PriceWatchRepository {
  return {
    async capabilities(signal) {
      const { data } = await apiRequest<Capabilities>('/price-watch-capabilities', { signal });
      // A test provider must never be advertised as a live source by the API build.
      return data.provider === 'MOCK_FLIGHT' ? { ...data, available: false } : data;
    },
    async list(tripId, cursor, signal) {
      const result = await apiRequest<PriceWatch[]>(`/trips/${enc(tripId)}/price-watches`, {
        query: { limit: WATCH_PAGE, cursor },
        signal,
      });
      return { items: result.data, nextCursor: text(result.meta.next_cursor) };
    },
    async observations(watchId, cursor, signal) {
      const result = await apiRequest<Observation[]>(
        `/price-watches/${enc(watchId)}/observations`,
        { query: { limit: OBSERVATION_PAGE, cursor }, signal },
      );
      const meta = result.meta;
      return {
        items: result.data,
        nextCursor: text(meta.next_cursor),
        check: {
          stale: meta.stale === true,
          lastError: text(meta.last_error),
          lastCheckedAt: text(meta.last_checked_at),
          nextCheckAt: text(meta.next_check_at),
          lastCheckStatus: text(meta.last_check_status) as CheckStatus | null,
        },
      };
    },
    async create(tripId, input, idempotencyKey) {
      const result = await apiRequest<PriceWatch>(`/trips/${enc(tripId)}/price-watches`, {
        method: 'POST',
        body: input,
        idempotencyKey,
      });
      return result.data;
    },
    async update(watch, patch) {
      const body: PriceWatchPatch = { ...patch, expected_version: watch.version };
      const result = await apiRequest<PriceWatch>(`/price-watches/${enc(watch.id)}`, {
        method: 'PATCH',
        body,
      });
      return result.data;
    },
    async command(watch, command) {
      const result = await apiRequest<PriceWatch>(`/price-watches/${enc(watch.id)}/${command}`, {
        method: 'POST',
        body: { expected_version: watch.version },
      });
      return result.data;
    },
  };
}
