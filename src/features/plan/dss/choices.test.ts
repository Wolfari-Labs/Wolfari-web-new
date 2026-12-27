import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildStops } from '../itinerary-model';
import {
  DEFAULTS,
  keepChoices,
  planRequest,
  roomLeft,
  savedChoices,
  scopeOf,
  type Choices,
} from './choices';
import {
  activity,
  at,
  DATES,
  location,
  planOf,
  titles,
  trip,
  uuid,
  ZONE,
} from './planner.fixtures';

const now = new Date(at('09:00', '2027-01-01'));
const places = [
  location(1, 'Cầu Rồng'),
  location(2, 'Khách sạn Sông Hàn', { category: 'accommodation' }),
  location(3, 'Chợ Hàn'),
  location(4, 'Quán chưa có ghim', { latitude: null, longitude: null }),
];
const scope = (plan = planOf(places), patch: Partial<Choices> = {}, today = now) =>
  scopeOf({ ...DEFAULTS, ...patch }, plan, trip, buildStops(plan, ZONE), DATES, today);
const timed = (n: number, title: string, from: string, to: string, patch: object = {}) =>
  activity(n, title, {
    starts_at: at(from),
    ends_at: at(to),
    selected_location_id: uuid(1),
    ...patch,
  });
afterEach(() => vi.restoreAllMocks());

describe('what the setup screen starts with', () => {
  it('picks every day and every saved place without a time, and sleeps at the only hotel', () => {
    const { dates, chosen, base } = scope();
    expect(dates).toEqual(DATES);
    expect(titles(chosen)).toEqual(['Cầu Rồng', 'Chợ Hàn', 'Quán chưa có ghim']);
    expect(base).toBe(uuid(2));
  });

  it('leaves out days that are over and places that already have an activity', () => {
    const plan = planOf(places, [timed(10, 'Ngắm cầu', '19:00', '20:00')]);
    const result = scope(plan, {}, new Date(at('09:00', DATES[1])));
    expect(result.open).toEqual(DATES.slice(1));
    expect(titles(result.places)).toEqual(['Chợ Hàn', 'Quán chưa có ghim']);
  });

  it('keeps choices as exceptions, so a place saved later joins by itself', () => {
    const choices = { skipped: [uuid(3)], dates: [DATES[1]] };
    const later = planOf([...places, location(5, 'Chùa Linh Ứng')]);
    const result = scope(later, choices);
    expect(titles(result.chosen)).toEqual(['Cầu Rồng', 'Quán chưa có ghim', 'Chùa Linh Ứng']);
    expect(result.dates).toEqual([DATES[1]]);
  });

  it('never guesses between two hotels, and accepts "none"', () => {
    const two = planOf([...places, location(6, 'Homestay', { category: 'accommodation' })]);
    expect(scope(two).base).toBeNull();
    expect(scope(planOf(places), { base: null }).base).toBeNull();
    // Any place on the map can be the base; it is then no longer a stop.
    const chosen = scope(planOf(places), { base: uuid(1) });
    expect(chosen.base).toBe(uuid(1));
    expect(titles(chosen.places)).not.toContain('Cầu Rồng');
  });

  it('offers more places only while the days have room', () => {
    expect(roomLeft(DEFAULTS, scope())).toBe(12);
    expect(
      roomLeft({ ...DEFAULTS, pace: 'RELAXED' }, scope(undefined, { dates: [DATES[0]] })),
    ).toBe(0);
  });
});

describe('activities that keep their time', () => {
  it('locks bookings by default, and what the server never moves for good', () => {
    const plan = planOf(places, [
      timed(10, 'Xem cầu', '09:00', '10:00'),
      timed(11, 'Ăn trưa (đã đặt bàn)', '12:00', '13:00'),
      timed(12, 'Ra sân bay', '15:00', '16:00', { activity_type: 'FLIGHT' }),
      timed(13, 'Nhận phòng', '14:00', '15:00', { selected_location_id: uuid(2) }),
      timed(14, 'Gặp bạn', '16:00', '17:00', { selected_location_id: null }),
      timed(15, 'Đón bình minh', '05:00', '06:00'),
    ]);
    expect(
      scope(plan).timed.map(({ activity: { title }, locked, always }) => [title, locked, always]),
    ).toEqual([
      ['Xem cầu', false, false],
      ['Ăn trưa (đã đặt bàn)', true, false],
      ['Ra sân bay', true, true],
      ['Nhận phòng', true, true],
      ['Gặp bạn', true, true],
      ['Đón bình minh', true, true],
    ]);
    const changed = scope(plan, {
      locks: { [uuid(10)]: true, [uuid(11)]: false, [uuid(12)]: false },
    });
    expect(changed.timed.slice(0, 3).map(({ locked }) => locked)).toEqual([true, false, true]);
  });
});

describe('the request', () => {
  it('sends every choice, so the server plans with what is on screen', () => {
    const plan = planOf(places, [timed(11, 'Ăn trưa (đã đặt bàn)', '12:00', '13:00')]);
    const choices = { ...DEFAULTS, pace: 'PACKED' as const };
    expect(planRequest(choices, scope(plan, choices), 3)).toEqual({
      expected_plan_version: 3,
      travel_mode: 'DRIVING',
      auto: {
        dates: DATES,
        selected_location_ids: [uuid(3), uuid(4)],
        locked_activity_ids: [uuid(11)],
        day_start: '08:00',
        day_end: '22:00',
        pace: 'PACKED',
        meal_breaks: true,
        base_location_id: uuid(2),
      },
    });
  });
});

describe('choices that outlive the panel', () => {
  it('come back for the same person and trip only', () => {
    const choices: Choices = { ...DEFAULTS, pace: 'RELAXED', skipped: ['a'], base: null };
    keepChoices('trip', 'me', choices);
    expect(savedChoices('trip', 'me')).toEqual(choices);
    expect(savedChoices('trip', 'friend')).toEqual(DEFAULTS);
  });

  it('fall back to the defaults when what is stored makes no sense or cannot be read', () => {
    sessionStorage.setItem(
      'wolfari.planner.me.trip',
      JSON.stringify({ pace: 'WARP', start: '25:00', skipped: [1], locks: { a: 'yes' } }),
    );
    expect(savedChoices('trip', 'me')).toEqual(DEFAULTS);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(savedChoices('trip', 'me')).toEqual(DEFAULTS);
  });
});
