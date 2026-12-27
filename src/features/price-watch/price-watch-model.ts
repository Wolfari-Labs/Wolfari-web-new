import { hasLocalTime, localTime, zonedInstant } from '@/features/plan/itinerary-model';
import { isApiError } from '@/lib/api/client';
import { errorMessageKey } from '@/components/ui/states';
import type { priceWatchVi } from '@/locales/price-watch.vi';
import { airportLabel, defaultAirports } from './airports';
import {
  CABIN_CLASSES,
  JOURNEY_TYPES,
  type CabinClass,
  type Capabilities,
  type JourneyType,
  type PriceWatch,
  type PriceWatchPatch,
  type PriceWatchWrite,
  type Provider,
} from './price-watch-repository';

type Copy = typeof priceWatchVi;
export type FormErrorKey = `priceWatch.form.errors.${keyof Copy['form']['errors']}`;
export type WatchErrorKey =
  `priceWatch.errors.${keyof Copy['errors']}` | ReturnType<typeof errorMessageKey>;

const IATA = /^[A-Z]{3}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const AMOUNT = /^[1-9]\d*$/;
const MAX_INT64 = 9_223_372_036_854_775_807n;

/** What the form edits. Dates are calendar days (YYYY-MM-DD); `stopTime` uses the departure airport zone when available. */
export interface WatchDraft {
  origin: string;
  destination: string;
  journeyType: JourneyType;
  departureDate: string;
  returnDate: string;
  stopTime: string;
  departureTimezone?: string;
  adults: number;
  children: number;
  infants: number;
  cabin: CabinClass;
  /** Whole VND, digits only. */
  threshold: string;
}
export type DraftField =
  | 'origin'
  | 'destination'
  | 'journeyType'
  | 'departureDate'
  | 'returnDate'
  | 'stopTime'
  | 'passengers'
  | 'cabin'
  | 'threshold';
export type DraftErrors = Partial<Record<DraftField, FormErrorKey>>;

/**
 * A new watch starts with the first option the source supports. The watch stops at local midnight
 * on the departure day unless the member picks another time.
 */
export function emptyDraft(capabilities: Capabilities | undefined): WatchDraft {
  const journeys = capabilities?.journey_types ?? JOURNEY_TYPES;
  const cabins = capabilities?.cabin_classes ?? CABIN_CLASSES;
  return {
    origin: '',
    destination: '',
    journeyType: journeys.includes('ONE_WAY') ? 'ONE_WAY' : (journeys[0] ?? 'ONE_WAY'),
    departureDate: '',
    returnDate: '',
    stopTime: '00:00',
    adults: 1,
    children: 0,
    infants: 0,
    cabin: cabins.includes('ECONOMY') ? 'ECONOMY' : (cabins[0] ?? 'ECONOMY'),
    threshold: '',
  };
}

export function draftFromWatch(watch: PriceWatch): WatchDraft {
  const query = watch.normalized_query;
  return {
    origin: query.origin,
    destination: query.destination,
    journeyType: query.journey_type,
    departureDate: query.departure_date,
    returnDate: query.return_date ?? '',
    stopTime: query.departure_timezone
      ? localTime(query.departure_at, query.departure_timezone)
      : query.departure_at.slice(11, 16),
    ...(query.departure_timezone ? { departureTimezone: query.departure_timezone } : {}),
    adults: query.passengers.adults,
    children: query.passengers.children,
    infants: query.passengers.infants,
    cabin: (CABIN_CLASSES as string[]).includes(query.cabin_class ?? '')
      ? (query.cabin_class as CabinClass)
      : 'ECONOMY',
    threshold: watch.threshold_price,
  };
}

/** Convert the chosen airport clock to an absolute instant. Older responses use UTC. */
export function stopInstant(
  draft: Pick<WatchDraft, 'departureDate' | 'stopTime' | 'departureTimezone'>,
) {
  if (draft.departureTimezone)
    return zonedInstant(draft.departureDate, draft.stopTime, draft.departureTimezone);
  return `${draft.departureDate}T${draft.stopTime}:00.000Z`;
}

const realDay = (value: string) =>
  DAY.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

/** Upper bounds the source allows for each passenger kind (the API never allows more than 9). */
export function passengerLimits(capabilities: Capabilities | undefined) {
  const total = Math.min(9, capabilities?.max_passengers ?? 9);
  return {
    total,
    adults: Math.min(9, capabilities?.max_adults ?? 9, total),
    children: Math.min(9, capabilities?.max_children ?? 9, Math.max(0, total - 1)),
    infants: Math.min(9, capabilities?.max_infants ?? 9, Math.max(0, total - 1)),
  };
}

/**
 * Checks the draft the way Automation does (FR-AU03: never send what the source cannot compare),
 * so the member sees the reason next to the field instead of a rejected request.
 */
export function validateDraft(
  draft: WatchDraft,
  capabilities: Capabilities | undefined,
  now = Date.now(),
): DraftErrors {
  const errors: DraftErrors = {};
  if (!IATA.test(draft.origin)) errors.origin = 'priceWatch.form.errors.iata';
  if (!IATA.test(draft.destination)) errors.destination = 'priceWatch.form.errors.iata';
  else if (draft.destination === draft.origin) errors.destination = 'priceWatch.form.errors.same';

  if (!realDay(draft.departureDate)) errors.departureDate = 'priceWatch.form.errors.date';
  if (!CLOCK.test(draft.stopTime)) errors.stopTime = 'priceWatch.form.errors.time';
  else if (
    !errors.departureDate &&
    draft.departureTimezone &&
    !hasLocalTime(stopInstant(draft), draft.departureDate, draft.stopTime, draft.departureTimezone)
  )
    errors.stopTime = 'priceWatch.form.errors.time';
  else if (!errors.departureDate && Date.parse(stopInstant(draft)) <= now)
    errors.departureDate = 'priceWatch.form.errors.past';
  if (draft.journeyType === 'ROUND_TRIP') {
    if (!realDay(draft.returnDate)) errors.returnDate = 'priceWatch.form.errors.date';
    else if (realDay(draft.departureDate) && draft.returnDate < draft.departureDate)
      errors.returnDate = 'priceWatch.form.errors.returnBefore';
  }

  const limits = passengerLimits(capabilities);
  const counts = [draft.adults, draft.children, draft.infants];
  if (!counts.every((value) => Number.isInteger(value) && value >= 0) || draft.adults < 1)
    errors.passengers = 'priceWatch.form.errors.passengers';
  else if (draft.infants > draft.adults) errors.passengers = 'priceWatch.form.errors.infants';
  else if (
    draft.adults > limits.adults ||
    draft.children > limits.children ||
    draft.infants > limits.infants ||
    draft.adults + draft.children + draft.infants > limits.total
  )
    errors.passengers = 'priceWatch.form.errors.unsupported';

  if (capabilities && !capabilities.journey_types.includes(draft.journeyType))
    errors.journeyType = 'priceWatch.form.errors.unsupported';
  if (capabilities && !capabilities.cabin_classes.includes(draft.cabin))
    errors.cabin = 'priceWatch.form.errors.unsupported';

  if (!AMOUNT.test(draft.threshold)) errors.threshold = 'priceWatch.form.errors.threshold';
  else if (BigInt(draft.threshold) > MAX_INT64)
    errors.threshold = 'priceWatch.form.errors.thresholdMax';
  return errors;
}

export function toWrite(draft: WatchDraft, provider: Provider): PriceWatchWrite {
  return {
    provider,
    origin: draft.origin,
    destination: draft.destination,
    departure_date: draft.departureDate,
    return_date: draft.journeyType === 'ROUND_TRIP' ? draft.returnDate : null,
    journey_type: draft.journeyType,
    passengers: { adults: draft.adults, children: draft.children, infants: draft.infants },
    cabin_class: draft.cabin,
    currency: 'VND',
    threshold_price: draft.threshold,
    departure_at: stopInstant(draft),
    ...(draft.departureTimezone ? { departure_timezone: draft.departureTimezone } : {}),
  };
}

/** Only the fields that changed; empty when the draft matches the watch. */
export function patchFrom(
  watch: PriceWatch,
  draft: WatchDraft,
): Omit<PriceWatchPatch, 'expected_version'> {
  const before = draftFromWatch(watch);
  const next = toWrite(draft, watch.normalized_query.provider);
  const patch: Omit<PriceWatchPatch, 'expected_version'> = {};
  if (draft.origin !== before.origin) patch.origin = next.origin;
  if (draft.destination !== before.destination) patch.destination = next.destination;
  if (draft.journeyType !== before.journeyType) patch.journey_type = next.journey_type;
  if (draft.departureDate !== before.departureDate) patch.departure_date = next.departure_date;
  if ((next.return_date ?? '') !== before.returnDate) patch.return_date = next.return_date ?? null;
  // The stop instant must fall on the departure day, so a new day always sends both.
  if (
    draft.departureDate !== before.departureDate ||
    draft.stopTime !== before.stopTime ||
    draft.departureTimezone !== before.departureTimezone
  ) {
    patch.departure_at = next.departure_at;
    if (draft.departureTimezone || before.departureTimezone)
      patch.departure_timezone = draft.departureTimezone ?? 'UTC';
  }
  if (
    draft.adults !== before.adults ||
    draft.children !== before.children ||
    draft.infants !== before.infants
  )
    patch.passengers = next.passengers;
  if (draft.cabin !== before.cabin) patch.cabin_class = draft.cabin;
  if (draft.threshold !== before.threshold) patch.threshold_price = next.threshold_price;
  return patch;
}

export const isLive = (watch: PriceWatch) => watch.status === 'ACTIVE' || watch.status === 'PAUSED';
export const isBelow = (price: string, threshold: string) => BigInt(price) < BigInt(threshold);

export interface Abilities {
  edit: boolean;
  pause: boolean;
  resume: boolean;
  stop: boolean;
  /** Why a live watch cannot be changed by this member, if it cannot. */
  reason: 'creatorOnly' | 'creatorOnlyOwner' | 'sourceOff' | 'expired' | null;
}

/**
 * Mirrors Automation's rules: only the creator edits, pauses or resumes; the creator or the trip
 * owner stops. Edit and resume also need the watch's own source to be the one switched on now,
 * and resume needs the stop time to be ahead. Nothing changes on an archived trip.
 */
export function abilities(
  watch: PriceWatch,
  context: {
    me: string | null;
    isOwner: boolean;
    writable: boolean;
    capabilities: Capabilities | undefined;
    now?: number;
  },
): Abilities {
  const none: Abilities = { edit: false, pause: false, resume: false, stop: false, reason: null };
  if (!context.writable || !isLive(watch)) return none;
  const own = watch.user_id === context.me;
  const stop = own || context.isOwner;
  if (!own) return { ...none, stop, reason: context.isOwner ? 'creatorOnlyOwner' : 'creatorOnly' };
  const sourceOn = Boolean(
    context.capabilities?.available &&
    context.capabilities.provider === watch.normalized_query.provider,
  );
  const ahead = Date.parse(watch.expires_at) > (context.now ?? Date.now());
  const paused = watch.status === 'PAUSED';
  return {
    edit: sourceOn,
    pause: watch.status === 'ACTIVE',
    resume: paused && sourceOn && ahead,
    stop,
    reason: !sourceOn ? 'sourceOff' : paused && !ahead ? 'expired' : null,
  };
}

const reasonOf = (error: unknown) =>
  isApiError(error) && error.details && typeof error.details === 'object'
    ? (error.details as { reason?: unknown }).reason
    : undefined;

/** A readable message for a failed watch change; never a raw server string. */
export function watchErrorKey(error: unknown): WatchErrorKey {
  const reason = reasonOf(error);
  if (reason === 'DEPARTURE_DATE_MISMATCH' || reason === 'DEPARTURE_TIMEZONE_INVALID')
    return 'priceWatch.errors.timezone';
  if (reason === 'PROVIDER_QUERY_UNSUPPORTED') return 'priceWatch.errors.unsupported';
  if (reason === 'PRICE_PROVIDER_NOT_CONFIGURED') return 'priceWatch.errors.notConfigured';
  if (reason === 'MEMBER_ACTIVE_WATCH_LIMIT') return 'priceWatch.errors.memberLimit';
  if (reason === 'TRIP_ACTIVE_WATCH_LIMIT') return 'priceWatch.errors.tripLimit';
  if (isApiError(error, 'VERSION_CONFLICT')) return 'priceWatch.errors.conflict';
  if (isApiError(error, 'STATE_CONFLICT')) return 'priceWatch.errors.state';
  if (isApiError(error, 'IDEMPOTENCY_CONFLICT')) return 'priceWatch.errors.duplicate';
  if (isApiError(error, 'VALIDATION_FAILED')) return 'priceWatch.errors.invalid';
  if (isApiError(error, 'PERMISSION_DENIED')) return 'priceWatch.errors.forbidden';
  return errorMessageKey(error);
}

/**
 * Whether the create request may have reached the server without an answer (network failure or
 * a transient 5xx). Retrying it must then reuse the same Idempotency-Key.
 */
export function outcomeUnknown(error: unknown) {
  if (!isApiError(error)) return false;
  if (error.status === 0) return true;
  return error.status >= 500 && reasonOf(error) !== 'PRICE_PROVIDER_NOT_CONFIGURED';
}

/** Safe provider error codes the Gateway forwards; anything else reads as "unavailable". */
export const PROVIDER_ERRORS = [
  'PROVIDER_TIMEOUT',
  'PROVIDER_NOT_SUPPORTED',
  'PROVIDER_RESPONSE_INVALID',
  'PROVIDER_UNAVAILABLE',
  'PROVIDER_AUTH_FAILED',
  'PROVIDER_RATE_LIMITED',
  'PROVIDER_NOT_CONFIGURED',
  'LEASE_EXHAUSTED',
] as const;
export type ProviderError = (typeof PROVIDER_ERRORS)[number];
export const providerError = (code: string): ProviderError =>
  (PROVIDER_ERRORS as readonly string[]).includes(code)
    ? (code as ProviderError)
    : 'PROVIDER_UNAVAILABLE';

export function routeOf(watch: PriceWatch, airports = defaultAirports, separator = '→') {
  const { origin, destination } = watch.normalized_query;
  return `${airportLabel(airports, origin)} ${separator} ${airportLabel(airports, destination)}`;
}
