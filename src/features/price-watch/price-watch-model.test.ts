import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { niceTicks } from './chart-model';
import {
  abilities,
  draftFromWatch,
  emptyDraft,
  outcomeUnknown,
  patchFrom,
  validateDraft,
  toWrite,
  watchErrorKey,
  type WatchDraft,
} from './price-watch-model';
import type { Capabilities, PriceWatch } from './price-watch-repository';

const REAL: Capabilities = {
  provider: 'SEARCHAPI_GOOGLE_FLIGHTS',
  available: true,
  journey_types: ['ONE_WAY'],
  cabin_classes: ['ECONOMY'],
  max_adults: 1,
  max_children: 0,
  max_infants: 0,
  max_passengers: 1,
  currencies: ['VND'],
};
const NOW = Date.parse('2026-12-03T00:00:00Z');

const draft = (change: Partial<WatchDraft> = {}): WatchDraft => ({
  ...emptyDraft(REAL),
  origin: 'SGN',
  destination: 'DAD',
  departureDate: '2026-12-20',
  threshold: '1500000',
  ...change,
});

const watch: PriceWatch = {
  id: 'w1',
  trip_id: 't1',
  user_id: 'me',
  query_group_id: 'g1',
  threshold_price: '1500000',
  currency: 'VND',
  status: 'ACTIVE',
  status_reason: null,
  version: 3,
  expires_at: '2026-12-20T00:00:00.000Z',
  last_alert_price: null,
  last_alert_at: null,
  normalized_query: {
    provider: 'SEARCHAPI_GOOGLE_FLIGHTS',
    transport_type: 'FLIGHT',
    origin: 'SGN',
    destination: 'DAD',
    departure_date: '2026-12-20',
    return_date: null,
    journey_type: 'ONE_WAY',
    passengers: { adults: 1, children: 0, infants: 0 },
    cabin_class: 'ECONOMY',
    currency: 'VND',
    departure_at: '2026-12-20T00:00:00.000Z',
  },
  created_at: '2026-11-20T00:00:00.000Z',
  updated_at: '2026-11-20T00:00:00.000Z',
};

describe('fare watch drafts', () => {
  it('keeps the local airport day even when the stop instant is on the previous UTC date', () => {
    const local = draft({ departureTimezone: 'Asia/Ho_Chi_Minh', stopTime: '00:30' });
    const input = toWrite(local, REAL.provider);
    expect(input.departure_at).toBe('2026-12-19T17:30:00.000Z');
    expect(input.departure_timezone).toBe('Asia/Ho_Chi_Minh');
    const stored = {
      ...watch,
      normalized_query: {
        ...watch.normalized_query,
        departure_at: input.departure_at,
        departure_timezone: input.departure_timezone,
      },
    };
    expect(draftFromWatch(stored).stopTime).toBe('00:30');
    expect(patchFrom(stored, draftFromWatch(stored))).toEqual({});
  });
  it('rejects the local clock gap at a daylight-saving transition', () => {
    const local = draft({
      departureTimezone: 'America/New_York',
      departureDate: '2027-03-14',
      stopTime: '02:30',
    });
    expect(validateDraft(local, REAL, NOW).stopTime).toBe('priceWatch.form.errors.time');
  });
  it('accept a supported one-way query and reject what Automation would refuse', () => {
    expect(validateDraft(draft(), REAL, NOW)).toEqual({});
    expect(validateDraft(draft({ origin: 'SG', destination: 'SGN' }), REAL, NOW)).toEqual({
      origin: 'priceWatch.form.errors.iata',
    });
    expect(validateDraft(draft({ destination: 'SGN' }), REAL, NOW).destination).toBe(
      'priceWatch.form.errors.same',
    );
    expect(validateDraft(draft({ departureDate: '2026-12-02' }), REAL, NOW).departureDate).toBe(
      'priceWatch.form.errors.past',
    );
    expect(validateDraft(draft({ departureDate: '2026-02-30' }), REAL, NOW).departureDate).toBe(
      'priceWatch.form.errors.date',
    );
    expect(validateDraft(draft({ threshold: '0' }), REAL, NOW).threshold).toBe(
      'priceWatch.form.errors.threshold',
    );
    expect(validateDraft(draft({ threshold: '9223372036854775808' }), REAL, NOW).threshold).toBe(
      'priceWatch.form.errors.thresholdMax',
    );
  });

  it('flag options the source cannot compare (FR-AU03)', () => {
    const errors = validateDraft(
      draft({ journeyType: 'ROUND_TRIP', returnDate: '2026-12-23', cabin: 'BUSINESS', adults: 2 }),
      REAL,
      NOW,
    );
    expect(errors).toEqual({
      journeyType: 'priceWatch.form.errors.unsupported',
      cabin: 'priceWatch.form.errors.unsupported',
      passengers: 'priceWatch.form.errors.unsupported',
    });
    expect(validateDraft(draft({ adults: 1, infants: 2 }), undefined, NOW).passengers).toBe(
      'priceWatch.form.errors.infants',
    );
  });

  it('patch only what changed, and move the stop instant with the flight date', () => {
    expect(patchFrom(watch, draftFromWatch(watch))).toEqual({});
    expect(patchFrom(watch, { ...draftFromWatch(watch), threshold: '1400000' })).toEqual({
      threshold_price: '1400000',
    });
    expect(patchFrom(watch, { ...draftFromWatch(watch), departureDate: '2026-12-21' })).toEqual({
      departure_date: '2026-12-21',
      departure_at: '2026-12-21T00:00:00.000Z',
    });
  });
});

describe('fare watch rules', () => {
  const context = { me: 'me', isOwner: false, writable: true, capabilities: REAL, now: NOW };

  it('let only the creator edit, pause or resume, and the creator or owner stop', () => {
    expect(abilities(watch, context)).toEqual({
      edit: true,
      pause: true,
      resume: false,
      stop: true,
      reason: null,
    });
    expect(abilities({ ...watch, user_id: 'other' }, context)).toMatchObject({
      edit: false,
      stop: false,
      reason: 'creatorOnly',
    });
    expect(abilities({ ...watch, user_id: 'other' }, { ...context, isOwner: true })).toMatchObject({
      edit: false,
      pause: false,
      stop: true,
      reason: 'creatorOnlyOwner',
    });
    expect(abilities({ ...watch, status: 'STOPPED' }, context).stop).toBe(false);
    expect(abilities(watch, { ...context, writable: false }).stop).toBe(false);
  });

  it('need the watch source switched on to edit or resume, and a future stop to resume', () => {
    const off = { ...context, capabilities: { ...REAL, provider: 'TRAVELPAYOUTS_CACHE' as const } };
    expect(abilities({ ...watch, status: 'PAUSED' }, off)).toMatchObject({
      edit: false,
      resume: false,
      stop: true,
      reason: 'sourceOff',
    });
    expect(
      abilities({ ...watch, status: 'PAUSED', expires_at: '2026-12-01T00:00:00.000Z' }, context),
    ).toMatchObject({ resume: false, reason: 'expired' });
  });

  it('map API failures to readable messages and spot unknown outcomes', () => {
    const conflict = new ApiError({ status: 409, code: 'VERSION_CONFLICT' });
    const limit = new ApiError({
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      details: { reason: 'MEMBER_ACTIVE_WATCH_LIMIT' },
    });
    const notReady = new ApiError({
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      details: { reason: 'PRICE_PROVIDER_NOT_CONFIGURED' },
    });
    expect(watchErrorKey(conflict)).toBe('priceWatch.errors.conflict');
    expect(watchErrorKey(limit)).toBe('priceWatch.errors.memberLimit');
    expect(watchErrorKey(notReady)).toBe('priceWatch.errors.notConfigured');
    expect(outcomeUnknown(notReady)).toBe(false);
    expect(outcomeUnknown(ApiError.network(new Error('offline')))).toBe(true);
    expect(outcomeUnknown(new ApiError({ status: 503, code: 'SERVICE_UNAVAILABLE' }))).toBe(true);
    expect(outcomeUnknown(conflict)).toBe(false);
  });
});

describe('chart scale', () => {
  it('uses round steps that cover the data', () => {
    expect(niceTicks(1_280_000, 1_940_000)).toEqual([
      1_200_000, 1_400_000, 1_600_000, 1_800_000, 2_000_000,
    ]);
  });
});
