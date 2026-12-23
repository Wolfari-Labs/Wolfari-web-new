import { describe, expect, it } from 'vitest';
import { readConfig } from './config';
import { formatTripRange, formatVnd, tripDayCount } from './format';
import { tripRange } from '@/features/trips/trips-repository';

// Intl inserts thin and no-break spaces; compare them as plain spaces.
const plain = (text: string) => text.replace(/\s/g, ' ');

describe('readConfig', () => {
  it('enables Google only for the API build with a public client ID', () => {
    const env = { VITE_GOOGLE_OAUTH_CLIENT_ID: ' example.apps.googleusercontent.com ' };
    expect(readConfig(env).googleOAuthClientId).toBe('example.apps.googleusercontent.com');
    expect(readConfig({ ...env, VITE_DATA_MODE: 'mock' }).googleOAuthClientId).toBeUndefined();
    expect(readConfig({ VITE_GOOGLE_OAUTH_CLIENT_ID: ' ' }).googleOAuthClientId).toBeUndefined();
  });
  it('uses the real API by default with every mock-only feature off', () => {
    expect(readConfig({})).toEqual({
      dataMode: 'api',
      features: { tasks: false, aiPlanner: false, discover: false, share: false, admin: false },
      travelDss: { optimize: false, validate: false },
    });
  });
  it('opts into each Travel DSS endpoint independently and never in mock mode', () => {
    const optimize = { VITE_TRAVEL_DSS_OPTIMIZE: 'true' };
    const validate = { VITE_TRAVEL_DSS_VALIDATE: 'true' };
    expect(readConfig(optimize).travelDss).toEqual({ optimize: true, validate: false });
    expect(readConfig(validate).travelDss).toEqual({ optimize: false, validate: true });
    expect(readConfig({ ...optimize, ...validate }).travelDss).toEqual({
      optimize: true,
      validate: true,
    });
    expect(readConfig({ ...optimize, ...validate, VITE_DATA_MODE: 'mock' }).travelDss).toEqual({
      optimize: false,
      validate: false,
    });
    expect(
      readConfig({ VITE_TRAVEL_DSS_OPTIMIZE: '1', VITE_TRAVEL_DSS_VALIDATE: 'TRUE' }).travelDss,
    ).toEqual({
      optimize: false,
      validate: false,
    });
  });
  it('turns mock-only features on in mock mode, and explicit flags win', () => {
    expect(readConfig({ VITE_DATA_MODE: 'mock', VITE_FEATURE_TASKS: 'false' }).features).toEqual({
      tasks: false,
      aiPlanner: true,
      discover: true,
      share: true,
      admin: true,
    });
    expect(readConfig({ VITE_FEATURE_DISCOVER: 'true' }).features.discover).toBe(false);
  });
  it('opens the admin console against the API only when asked to', () => {
    expect(readConfig({ VITE_FEATURE_ADMIN: 'true' }).features.admin).toBe(true);
    expect(readConfig({ VITE_FEATURE_ADMIN: '1' }).features.admin).toBe(false);
    expect(readConfig({ VITE_DATA_MODE: 'mock', VITE_FEATURE_ADMIN: 'false' }).features.admin).toBe(
      false,
    );
  });
});

describe('trip dates', () => {
  it('stores the last day as an exclusive end at the next midnight (+07:00)', () => {
    expect(tripRange('2026-12-20', '2026-12-23')).toEqual({
      start_at: '2026-12-20T00:00:00+07:00',
      end_at: '2026-12-24T00:00:00+07:00',
    });
    expect(tripRange('2026-12-31', '2026-12-31').end_at).toBe('2027-01-01T00:00:00+07:00');
  });
  it('shows the inclusive range and day count in the trip time zone', () => {
    const { start_at, end_at } = tripRange('2026-12-20', '2026-12-23');
    expect(tripDayCount(start_at, end_at, 'Asia/Ho_Chi_Minh')).toBe(4);
    expect(plain(formatTripRange(start_at, end_at, 'Asia/Ho_Chi_Minh', 'en'))).toBe(
      '20 – 23 Dec 2026',
    );
  });
  it('formats exact VND amounts', () => {
    expect(plain(formatVnd('15000000', 'vi'))).toBe('15.000.000 ₫');
    expect(formatVnd('9007199254740993', 'en')).toContain('9,007,199,254,740,993');
  });
});
