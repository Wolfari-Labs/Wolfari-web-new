import type { components } from '@/lib/api/generated/price-watch';
import { ApiError } from '@/lib/api/client';
import { MOCK_USER } from '@/features/auth/auth-repository.mock';
import { MOCK_TRIPS } from '@/features/trips/trips-repository.mock';
import {
  OBSERVATION_PAGE,
  WATCH_PAGE,
  type Capabilities,
  type CheckStatus,
  type Observation,
  type PriceWatch,
  type PriceWatchPatch,
  type PriceWatchRepository,
  type PriceWatchWrite,
  type Provider,
} from './price-watch-repository';

type NormalizedQuery = components['schemas']['NormalizedQuery'];

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Automation checks each query group once per six-hour slot. */
const SLOT = 6 * HOUR;
const COOLDOWN = DAY;

/** Both real sources compare one-way economy fares for one adult (price-watch-capabilities.ts). */
const REFERENCE_FARES: Omit<Capabilities, 'provider' | 'available'> = {
  journey_types: ['ONE_WAY'],
  cabin_classes: ['ECONOMY'],
  max_adults: 1,
  max_children: 0,
  max_infants: 0,
  max_passengers: 1,
  currencies: ['VND'],
};
const EVERYTHING: Omit<Capabilities, 'provider' | 'available'> = {
  journey_types: ['ONE_WAY', 'ROUND_TRIP'],
  cabin_classes: ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'],
  max_adults: 9,
  max_children: 9,
  max_infants: 9,
  max_passengers: 9,
  currencies: ['VND'],
};
const supported = (provider: Provider) =>
  provider === 'MOCK_FLIGHT' ? EVERYTHING : REFERENCE_FARES;

/** Same ids the mock trips repository gives its crew members. */
const crewId = (trip: number, member: number) =>
  `40000000-0000-4000-8000-${String(trip * 100 + member).padStart(12, '0')}`;
const tripId = (index: number) => MOCK_TRIPS[index - 1]?.id ?? '';
/** Active, unexpired watches allowed per member and per trip (PRICE_WATCH_ACTIVE_LIMITS). */
const LIMITS = { member: 20, trip: 200 };

let counter = 0;
const uuid = (prefix: string) =>
  `${prefix}-0000-4000-8000-${String(900_000 + ++counter).padStart(12, '0')}`;

/** Small deterministic generator so the sample history looks the same on every load. */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}
const hash = (text: string) =>
  [...text].reduce((value, char) => (Math.imul(value, 31) + char.charCodeAt(0)) >>> 0, 7);

const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);
const later = (a: string, b: string) => (a > b ? a : b);
/** The trip's first or last day, or a day two weeks ahead once that date has passed. */
const ahead = (day: string, now: number, extra = 0) => later(day, isoDay(now + (14 + extra) * DAY));

interface Group {
  id: string;
  key: string;
  query: NormalizedQuery;
  /** Newest first, like the API. */
  observations: Observation[];
  lastError: string | null;
  lastCheckedAt: string | null;
  nextCheckAt: string | null;
  lastCheckStatus: CheckStatus | null;
  createdAt: number;
}
interface Stored {
  watch: PriceWatch;
  alertArmed: boolean;
  idempotency?: { key: string; body: string };
}

function fail(status: number, code: string, details: Record<string, unknown> | null = null) {
  return new ApiError({ status, code, details, retryable: status >= 500 && status !== 503 });
}

const IATA = /^[A-Z]{3}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const realDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  DATE.test(value) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

/** Automation's normalizeWatch: upper-case codes, real days, a future stop on the departure day. */
function normalize(input: PriceWatchWrite, now: number): NormalizedQuery {
  const invalid = () => fail(400, 'VALIDATION_FAILED');
  const provider = input.provider ?? 'SEARCHAPI_GOOGLE_FLIGHTS';
  const origin = String(input.origin ?? '')
    .trim()
    .toUpperCase();
  const destination = String(input.destination ?? '')
    .trim()
    .toUpperCase();
  if (!IATA.test(origin) || !IATA.test(destination) || origin === destination) throw invalid();
  if (!realDay(input.departure_date)) throw invalid();
  const returnDate = input.return_date ?? null;
  if (input.journey_type === 'ONE_WAY' ? returnDate !== null : !realDay(returnDate))
    throw invalid();
  if (returnDate && returnDate < input.departure_date) throw invalid();
  const departureAt = Date.parse(input.departure_at);
  if (!Number.isFinite(departureAt) || departureAt <= now) throw invalid();
  if (new Date(departureAt).toISOString().slice(0, 10) !== input.departure_date) throw invalid();
  const { adults, children = 0, infants = 0 } = input.passengers ?? { adults: 0 };
  if (
    ![adults, children, infants].every(Number.isInteger) ||
    adults < 1 ||
    children < 0 ||
    infants < 0 ||
    infants > adults ||
    adults + children + infants > 9
  )
    throw invalid();
  if (!/^[1-9]\d*$/.test(input.threshold_price)) throw invalid();
  const cabin = input.cabin_class ?? 'ECONOMY';
  const can = supported(provider);
  if (
    !can.journey_types.includes(input.journey_type) ||
    !can.cabin_classes.includes(cabin) ||
    adults > can.max_adults ||
    children > can.max_children ||
    infants > can.max_infants ||
    adults + children + infants > can.max_passengers
  )
    throw fail(400, 'VALIDATION_FAILED', { reason: 'PROVIDER_QUERY_UNSUPPORTED' });
  return {
    provider,
    transport_type: 'FLIGHT',
    origin,
    destination,
    departure_date: input.departure_date,
    return_date: returnDate,
    journey_type: input.journey_type,
    passengers: { adults, children, infants },
    cabin_class: cabin,
    currency: 'VND',
    departure_at: new Date(departureAt).toISOString(),
  };
}

/** Price-alert.domain.ts: below the threshold, 24 h cooldown, then re-armed or 5% lower. */
function evaluate(stored: Stored, price: string, at: number) {
  const watch = stored.watch;
  const value = BigInt(price);
  if (value >= BigInt(watch.threshold_price)) {
    stored.alertArmed = true;
    return;
  }
  if (watch.last_alert_at && at - Date.parse(watch.last_alert_at) < COOLDOWN) return;
  const fires =
    watch.last_alert_price === null ||
    stored.alertArmed ||
    value * 100n <= BigInt(watch.last_alert_price) * 95n;
  if (!fires) return;
  stored.alertArmed = false;
  stored.watch = {
    ...watch,
    last_alert_price: price,
    last_alert_at: new Date(at).toISOString(),
    version: watch.version + 1,
  };
}

function observation(group: Group, price: number, at: number, seed: number): Observation {
  const provider = group.query.provider;
  const metadata: Observation['fare_metadata'] =
    provider === 'MOCK_FLIGHT'
      ? {
          provider_fare_id: `mock-${(seed >>> 0).toString(16).padStart(8, '0')}`,
          carrier_code: 'WF',
          fare_class: group.query.cabin_class,
          baggage_summary: 'MOCK_DATA',
        }
      : provider === 'TRAVELPAYOUTS_CACHE'
        ? {
            data_kind: 'CACHED_REFERENCE',
            provider_found_at: new Date(at - 9 * HOUR).toISOString(),
            provider_expires_at: new Date(at + 2 * DAY).toISOString(),
            fare_class: 'ECONOMY',
            source_freshness: 'FRESH_REFERENCE',
          }
        : {
            data_kind: 'FLIGHT_SEARCH',
            provider_found_at: new Date(at - 40_000).toISOString(),
            fare_class: 'ECONOMY',
            source_freshness: 'FRESH_REFERENCE',
          };
  return {
    id: uuid('81000000'),
    price: String(price),
    currency: 'VND',
    provider,
    observed_at: new Date(at).toISOString(),
    fetched_at: new Date(at + 2_000).toISOString(),
    fare_metadata: metadata,
  };
}

/**
 * Offline fare watches. Rules follow Automation (price-watch.service.ts): any member creates a
 * watch on an active trip, only its creator edits, pauses or resumes it, and the creator or the
 * trip owner stops it. Each change needs the current version. Sample trips get a few watches with
 * weeks of six-hourly prices: one under its threshold, one paused, one whose last check failed.
 */
export function createMockPriceWatchRepository(
  options: {
    capabilities?: Partial<Capabilities>;
    /** Start with no watches at all. */
    empty?: boolean;
    /** How long after creation a new query gets its first price (default 15 s). */
    firstCheckMs?: number;
    now?: () => number;
  } = {},
): PriceWatchRepository {
  const clock = options.now ?? Date.now;
  const start = clock();
  const provider = options.capabilities?.provider ?? 'SEARCHAPI_GOOGLE_FLIGHTS';
  const capabilities: Capabilities = {
    provider,
    available: true,
    ...supported(provider),
    ...options.capabilities,
  };
  const firstCheckMs = options.firstCheckMs ?? 15_000;
  const groups = new Map<string, Group>();
  const watches: Stored[] = [];
  // The current six-hour slot, started at least ten minutes ago so seeded checks are in the past.
  const slot = Math.floor((start - 10 * 60_000) / SLOT) * SLOT;

  function groupFor(query: NormalizedQuery, now: number): Group {
    const key = JSON.stringify(query);
    const found = [...groups.values()].find((group) => group.key === key);
    if (found) return found;
    const group: Group = {
      id: uuid('80000000'),
      key,
      query,
      observations: [],
      lastError: null,
      lastCheckedAt: null,
      nextCheckAt: new Date(now).toISOString(),
      lastCheckStatus: 'PENDING',
      createdAt: now,
    };
    groups.set(group.id, group);
    return group;
  }

  const active = (stored: Stored, now: number) =>
    stored.watch.status === 'ACTIVE' && Date.parse(stored.watch.expires_at) > now;

  /** Keeps the group's schedule in step with its watches, like reconcileQueryGroup. */
  function reconcile(group: Group, now: number) {
    const any = watches.some(
      (stored) => stored.watch.query_group_id === group.id && active(stored, now),
    );
    if (!any) group.nextCheckAt = null;
    else if (!group.nextCheckAt) group.nextCheckAt = new Date(now).toISOString();
  }

  /** A new query gets its first price shortly after creation, as the worker would fetch it. */
  function runFirstCheck(group: Group, now: number) {
    if (group.observations.length > 0 || group.lastCheckStatus !== 'PENDING') return;
    if (now - group.createdAt < firstCheckMs) return;
    if (!watches.some((stored) => stored.watch.query_group_id === group.id && active(stored, now)))
      return;
    const seed = hash(group.key);
    const price = 900_000 + (seed % 160) * 10_000;
    const at = group.createdAt + firstCheckMs;
    group.observations.unshift(observation(group, price, at, seed));
    group.lastCheckStatus = 'SUCCEEDED';
    group.lastCheckedAt = new Date(at).toISOString();
    group.nextCheckAt = new Date(Math.floor(at / SLOT) * SLOT + SLOT).toISOString();
    for (const stored of watches)
      if (stored.watch.query_group_id === group.id) evaluate(stored, String(price), at);
  }

  /** Seeds a watch and its history: `count` checks, the newest `endSlots` slots ago. */
  function seed(spec: {
    trip: number;
    user: string;
    query: Omit<NormalizedQuery, 'transport_type' | 'currency'>;
    threshold: string;
    status: PriceWatch['status'];
    createdDaysAgo: number;
    history: { count: number; endSlots: number; from: number; to: number; jitter: number };
    lastCheck?: { status: CheckStatus; error?: string };
  }) {
    const query: NormalizedQuery = { ...spec.query, transport_type: 'FLIGHT', currency: 'VND' };
    const group = groupFor(query, start);
    const created = start - spec.createdDaysAgo * DAY;
    const stored: Stored = {
      alertArmed: true,
      watch: {
        id: uuid('82000000'),
        trip_id: tripId(spec.trip),
        user_id: spec.user,
        query_group_id: group.id,
        threshold_price: spec.threshold,
        currency: 'VND',
        status: spec.status,
        status_reason:
          spec.status === 'STOPPED' ? 'USER_STOPPED' : spec.status === 'EXPIRED' ? 'EXPIRED' : null,
        version: 1,
        expires_at: query.departure_at,
        last_alert_price: null,
        last_alert_at: null,
        normalized_query: query,
        created_at: new Date(created).toISOString(),
        updated_at: new Date(created).toISOString(),
      },
    };
    watches.push(stored);
    const next = random(hash(group.key));
    const { count, endSlots, from, to, jitter } = spec.history;
    for (let index = 0; index < count; index++) {
      // Oldest first: a drifting trend with a weekly swing and some noise, in 10,000 VND steps.
      const share = count === 1 ? 1 : index / (count - 1);
      const wave = Math.sin(share * Math.PI * 3) * jitter * 0.6;
      const noise = (next() - 0.5) * jitter;
      const raw = index === count - 1 ? to : from + (to - from) * share + wave + noise;
      const price = Math.max(500_000, Math.round(raw / 10_000) * 10_000);
      const at = slot - (endSlots + count - 1 - index) * SLOT + 3 * 60_000;
      group.observations.unshift(observation(group, price, at, next() * 2 ** 32));
      evaluate(stored, String(price), at);
    }
    const newest = group.observations[0];
    group.lastCheckedAt = newest?.observed_at ?? null;
    group.lastCheckStatus = newest ? 'SUCCEEDED' : 'PENDING';
    if (spec.lastCheck) {
      group.lastCheckStatus = spec.lastCheck.status;
      group.lastError = spec.lastCheck.error ?? null;
      group.lastCheckedAt = new Date(slot + 5 * 60_000).toISOString();
    }
    group.nextCheckAt = new Date(slot + SLOT).toISOString();
    // Paused or stopped by its creator just after the last check; expired at its stop time.
    if (spec.status !== 'ACTIVE') {
      const changedAt =
        spec.status === 'EXPIRED' ? Date.parse(query.departure_at) : slot - (endSlots - 1) * SLOT;
      stored.watch = {
        ...stored.watch,
        version: stored.watch.version + 1,
        updated_at: new Date(changedAt).toISOString(),
      };
    }
    reconcile(group, start);
  }

  if (!options.empty) {
    const me = MOCK_USER.id;
    const family = MOCK_TRIPS[0];
    const first = family ? family.start_at.slice(0, 10) : isoDay(start + 17 * DAY);
    const outbound = ahead(first, start);
    // end_at is midnight after the last day, in the trip's own zone.
    const last = family
      ? isoDay(Date.parse(`${family.end_at.slice(0, 10)}T00:00:00Z`) - DAY)
      : first;
    const back = ahead(last, start, 3);
    const leg = (origin: string, destination: string, day: string) => ({
      provider: 'SEARCHAPI_GOOGLE_FLIGHTS' as const,
      origin,
      destination,
      departure_date: day,
      return_date: null,
      journey_type: 'ONE_WAY' as const,
      passengers: { adults: 1, children: 0, infants: 0 },
      cabin_class: 'ECONOMY',
      departure_at: `${day}T00:00:00.000Z`,
    });
    seed({
      trip: 1,
      user: me,
      query: leg('SGN', 'DAD', outbound),
      threshold: '1500000',
      status: 'ACTIVE',
      createdDaysAgo: 22,
      history: { count: 84, endSlots: 0, from: 1_860_000, to: 1_390_000, jitter: 120_000 },
    });
    seed({
      trip: 1,
      user: crewId(1, 0),
      query: leg('HAN', 'DAD', outbound),
      threshold: '1200000',
      status: 'ACTIVE',
      createdDaysAgo: 11,
      history: { count: 40, endSlots: 1, from: 1_620_000, to: 1_340_000, jitter: 90_000 },
      lastCheck: { status: 'FAILED', error: 'PROVIDER_TIMEOUT' },
    });
    seed({
      trip: 1,
      user: me,
      query: leg('DAD', 'SGN', back),
      threshold: '1300000',
      status: 'PAUSED',
      createdDaysAgo: 19,
      history: { count: 56, endSlots: 16, from: 1_640_000, to: 1_480_000, jitter: 100_000 },
    });
    seed({
      trip: 1,
      user: crewId(1, 1),
      query: {
        provider: 'MOCK_FLIGHT',
        origin: 'SGN',
        destination: 'DAD',
        departure_date: outbound,
        return_date: back,
        journey_type: 'ROUND_TRIP',
        passengers: { adults: 2, children: 1, infants: 0 },
        cabin_class: 'BUSINESS',
        departure_at: `${outbound}T00:00:00.000Z`,
      },
      threshold: '2000000',
      status: 'STOPPED',
      createdDaysAgo: 30,
      history: { count: 24, endSlots: 40, from: 2_400_000, to: 2_150_000, jitter: 600_000 },
    });
    // A finished trip keeps the history of a watch that stopped by itself at departure.
    const past = MOCK_TRIPS[2];
    const day = past?.start_at.slice(0, 10) ?? '';
    const since = Math.floor((slot - Date.parse(`${day}T00:00:00.000Z`)) / SLOT);
    if (past && since > 0)
      seed({
        trip: 3,
        user: me,
        query: leg('SGN', 'PQC', day),
        threshold: '900000',
        status: 'EXPIRED',
        createdDaysAgo: Math.ceil(since / 4) + 14,
        history: { count: 48, endSlots: since + 1, from: 1_150_000, to: 980_000, jitter: 80_000 },
      });
  }

  function find(watchId: string) {
    const stored = watches.find((item) => item.watch.id === watchId);
    if (!stored) throw fail(404, 'RESOURCE_NOT_FOUND');
    return stored;
  }
  function trip(id: string) {
    const found = MOCK_TRIPS.find((item) => item.id === id);
    if (!found) throw fail(404, 'RESOURCE_NOT_FOUND');
    return found;
  }
  /** writeContext: the trip must be active, not archived. */
  function writable(id: string) {
    const found = trip(id);
    if (found.archived_at || found.lifecycle === 'ARCHIVED') throw fail(409, 'STATE_CONFLICT');
    return found;
  }
  function sourceReady(query: NormalizedQuery) {
    if (capabilities.available && query.provider === capabilities.provider) return;
    if (query.provider === 'MOCK_FLIGHT') throw fail(400, 'VALIDATION_FAILED');
    throw fail(503, 'SERVICE_UNAVAILABLE', { reason: 'PRICE_PROVIDER_NOT_CONFIGURED' });
  }
  function versioned(stored: Stored, expected: number) {
    if (stored.watch.version !== expected)
      throw fail(409, 'VERSION_CONFLICT', { current_version: stored.watch.version });
  }
  function capacity(tripIdValue: string, now: number) {
    const live = watches.filter(
      (stored) => stored.watch.trip_id === tripIdValue && active(stored, now),
    );
    if (live.filter((stored) => stored.watch.user_id === MOCK_USER.id).length >= LIMITS.member)
      throw fail(429, 'RESOURCE_EXHAUSTED', { reason: 'MEMBER_ACTIVE_WATCH_LIMIT' });
    if (live.length >= LIMITS.trip)
      throw fail(429, 'RESOURCE_EXHAUSTED', { reason: 'TRIP_ACTIVE_WATCH_LIMIT' });
  }
  const page = <T>(items: T[], cursor: string | null, limit: number) => {
    const offset = cursor ? Number(cursor) : 0;
    const next = offset + limit;
    return {
      items: items.slice(offset, next),
      nextCursor: next < items.length ? String(next) : null,
    };
  };
  const touch = (stored: Stored, change: Partial<PriceWatch>, now: number) => {
    stored.watch = {
      ...stored.watch,
      ...change,
      version: stored.watch.version + 1,
      updated_at: new Date(now).toISOString(),
    };
    return structuredClone(stored.watch);
  };

  return {
    async capabilities() {
      return structuredClone(capabilities);
    },
    async list(id, cursor) {
      trip(id);
      const items = watches
        .filter((stored) => stored.watch.trip_id === id)
        .map((stored) => structuredClone(stored.watch))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      return page(items, cursor, WATCH_PAGE);
    },
    async observations(watchId, cursor) {
      const stored = find(watchId);
      const group = groups.get(stored.watch.query_group_id);
      if (!group) throw fail(404, 'RESOURCE_NOT_FOUND');
      runFirstCheck(group, clock());
      const result = page(structuredClone(group.observations), cursor, OBSERVATION_PAGE);
      return {
        ...result,
        check: {
          stale: group.lastError !== null && group.observations.length > 0,
          lastError: group.lastError,
          lastCheckedAt: group.lastCheckedAt,
          nextCheckAt: group.nextCheckAt,
          lastCheckStatus: group.lastCheckStatus,
        },
      };
    },
    async create(id, input, idempotencyKey) {
      const now = clock();
      writable(id);
      const body = JSON.stringify(input);
      const replay = watches.find((stored) => stored.idempotency?.key === idempotencyKey);
      if (replay) {
        if (replay.idempotency?.body !== body || replay.watch.trip_id !== id)
          throw fail(409, 'IDEMPOTENCY_CONFLICT');
        return structuredClone(replay.watch);
      }
      const query = normalize({ ...input, provider: input.provider ?? capabilities.provider }, now);
      sourceReady(query);
      capacity(id, now);
      const group = groupFor(query, now);
      const stored: Stored = {
        alertArmed: true,
        idempotency: { key: idempotencyKey, body },
        watch: {
          id: uuid('82000000'),
          trip_id: id,
          user_id: MOCK_USER.id,
          query_group_id: group.id,
          threshold_price: input.threshold_price,
          currency: 'VND',
          status: 'ACTIVE',
          status_reason: null,
          version: 1,
          expires_at: query.departure_at,
          last_alert_price: null,
          last_alert_at: null,
          normalized_query: query,
          created_at: new Date(now).toISOString(),
          updated_at: new Date(now).toISOString(),
        },
      };
      watches.push(stored);
      reconcile(group, now);
      return structuredClone(stored.watch);
    },
    async update(watch, patch: Omit<PriceWatchPatch, 'expected_version'>) {
      const now = clock();
      const stored = find(watch.id);
      writable(stored.watch.trip_id);
      if (stored.watch.user_id !== MOCK_USER.id) throw fail(403, 'PERMISSION_DENIED');
      if (Object.keys(patch).length === 0) throw fail(400, 'VALIDATION_FAILED');
      const current = stored.watch.normalized_query;
      const query = normalize(
        {
          provider: patch.provider ?? current.provider,
          origin: patch.origin ?? current.origin,
          destination: patch.destination ?? current.destination,
          departure_date: patch.departure_date ?? current.departure_date,
          return_date: patch.return_date === undefined ? current.return_date : patch.return_date,
          journey_type: patch.journey_type ?? current.journey_type,
          passengers: patch.passengers ?? current.passengers,
          cabin_class:
            patch.cabin_class === undefined
              ? (current.cabin_class as PriceWatchWrite['cabin_class'])
              : patch.cabin_class,
          currency: 'VND',
          threshold_price: patch.threshold_price ?? stored.watch.threshold_price,
          departure_at: patch.departure_at ?? current.departure_at,
        },
        now,
      );
      sourceReady(query);
      versioned(stored, watch.version);
      if (stored.watch.status === 'STOPPED' || stored.watch.status === 'EXPIRED')
        throw fail(409, 'STATE_CONFLICT');
      const threshold = patch.threshold_price ?? stored.watch.threshold_price;
      const before = groups.get(stored.watch.query_group_id);
      const group = groupFor(query, now);
      if (
        group === before &&
        threshold === stored.watch.threshold_price &&
        query.departure_at === stored.watch.expires_at
      )
        return structuredClone(stored.watch);
      if (group !== before || threshold !== stored.watch.threshold_price) stored.alertArmed = true;
      const saved = touch(
        stored,
        {
          query_group_id: group.id,
          threshold_price: threshold,
          expires_at: query.departure_at,
          normalized_query: query,
        },
        now,
      );
      reconcile(group, now);
      if (before && before !== group) reconcile(before, now);
      return saved;
    },
    async command(watch, command) {
      const now = clock();
      const stored = find(watch.id);
      if (command === 'resume') sourceReady(stored.watch.normalized_query);
      const found = writable(stored.watch.trip_id);
      const own = stored.watch.user_id === MOCK_USER.id;
      const owner = found.current_membership.role === 'OWNER';
      if (!own && !(command === 'stop' && owner)) throw fail(403, 'PERMISSION_DENIED');
      if (command === 'resume' && Date.parse(stored.watch.expires_at) <= now)
        throw fail(409, 'STATE_CONFLICT');
      const status = stored.watch.status;
      const next =
        command === 'pause' && status === 'ACTIVE'
          ? 'ACTIVE_TO_PAUSED'
          : command === 'resume' && status === 'PAUSED'
            ? 'PAUSED_TO_ACTIVE'
            : command === 'stop' && (status === 'ACTIVE' || status === 'PAUSED')
              ? 'TO_STOPPED'
              : null;
      if (!next) throw fail(409, 'STATE_CONFLICT');
      versioned(stored, watch.version);
      if (next === 'PAUSED_TO_ACTIVE') capacity(stored.watch.trip_id, now);
      const saved = touch(
        stored,
        next === 'ACTIVE_TO_PAUSED'
          ? { status: 'PAUSED' }
          : next === 'PAUSED_TO_ACTIVE'
            ? { status: 'ACTIVE' }
            : { status: 'STOPPED', status_reason: 'USER_STOPPED' },
        now,
      );
      const group = groups.get(stored.watch.query_group_id);
      if (group) reconcile(group, now);
      return saved;
    },
  };
}
