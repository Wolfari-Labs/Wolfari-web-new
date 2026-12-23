import { describe, expect, it } from 'vitest';
import { scheduleChange, slot, validSlot } from './activity-form-model';
import { tripRange } from '@/features/trips/trips-repository';
import { dressIdeas, dressRegion, dressWeather, plainText } from './dress-ideas';
import { dayJourney, dayOrder, tripDates, zonedInstant, type Stop } from './itinerary-model';
import { formatDegrees, inVietnam, parseDegrees, splitPair } from './pin-model';
import type { Activity, Coordinate } from './plan-repository';
import {
  changeToDay,
  clearedTimes,
  dragInDay,
  fixedTimePair,
  insertInDay,
  matchesDayPreview,
  moveInDay,
  previewMove,
  withDayOrder,
} from './reorder-model';
import { pathKm, suggestDayOrder } from './route-order-model';
import { canAdd, readSuggestions } from './suggestions-model';

const zone = 'Asia/Ho_Chi_Minh';
const activity = (
  id: string,
  position: number,
  start: string | null,
  extra: Partial<Activity> = {},
): Activity =>
  ({
    id,
    title: `Activity ${id}`,
    position,
    starts_at: start ? `2027-01-10T${start}:00+07:00` : null,
    ends_at: start ? `2027-01-10T${start}:00+07:00` : null,
    scheduled_date: start ? null : '2027-01-10',
    selected_location_id: null,
    ...extra,
  }) as Activity;
const ids = (list: Activity[]) => list.map((item) => item.id);

describe('day order and moves', () => {
  it('does not promise a change when moving two timed rows back to the stored order', () => {
    const all = [activity('late', 0, '14:00'), activity('early', 1, '08:00')];
    const shown = dayOrder(all);
    const order = moveInDay(all, shown, 0, 1)!;
    expect(order).toEqual(['late', 'early']);
    expect(fixedTimePair(shown)).toBe(0);
    expect(matchesDayPreview(shown, order, clearedTimes(all, order, zone))).toBe(false);
    expect(
      fixedTimePair(dayOrder([activity('early', 0, '08:00'), activity('late', 1, '14:00')])),
    ).toBeNull();
  });

  it('uses a physical slot after removal to drop a new day-only activity between time-sorted rows', () => {
    const loose = activity('loose', 0, null, { scheduled_date: '2027-01-11' });
    const late = activity('late', 1, '14:00');
    const other = activity('other', 2, null, { scheduled_date: '2027-01-12' });
    const early = activity('early', 3, '08:00');
    const all = [loose, late, other, early];
    const shown = dayOrder([late, early]);
    const order = insertInDay(all, shown, loose, 1);
    expect(order).toEqual(['late', 'other', 'loose', 'early']);
    const saved = all
      .filter((item) => item !== other)
      .map((item) => ({ ...item, position: order.indexOf(item.id) }));
    expect(ids(dayOrder(saved))).toEqual(['early', 'loose', 'late']);
  });

  it('uses A → B → A visits with unique markers, skips repeated A and never joins missing stops or different days', () => {
    const stops = ['A', 'B'].map((id) => ({ location: { id } }) as Stop);
    const visit = (place: string | null, pos: number) =>
      activity(String(pos), pos, null, { selected_location_id: place });
    const path = dayJourney(
      [
        [visit('A', 0), visit('A', 1), visit('B', 2), visit('A', 3)],
        [],
        [visit('B', 4), visit(null, 5), visit('A', 6)],
      ],
      stops,
    );
    expect(path.markers).toEqual(stops);
    expect(path.visits.map((s) => s?.location.id ?? null)).toEqual([
      'A',
      'B',
      'A',
      null,
      'B',
      null,
      'A',
    ]);
    expect([...path.boundaries]).toEqual([2, 3]);
  });

  it('keeps day-only activities in their plan place and fills the rest by start time', () => {
    // Created later but earlier in the day: the timed slots are filled in time order.
    const late = activity('late', 0, '10:00');
    const loose = activity('loose', 1, null);
    const early = activity('early', 2, '08:00');
    expect(ids(dayOrder([late, loose, early]))).toEqual(['early', 'loose', 'late']);
  });

  it('moves within a day without touching other days, and reports cleared times', () => {
    const other = activity('other', 0, '07:00', {
      starts_at: '2027-01-11T07:00:00+07:00',
      ends_at: '2027-01-11T08:00:00+07:00',
    });
    const a = activity('a', 1, '09:00');
    const b = activity('b', 2, '10:00');
    const c = activity('c', 3, null);
    const all = [other, a, b, c];
    const day = dayOrder([a, b, c]);

    // A day-only activity moves up past a timed one: no time is lost.
    const up = moveInDay(all, day, 2, -1);
    expect(up).toEqual(['other', 'a', 'c', 'b']);
    expect(clearedTimes(all, up ?? [], zone)).toEqual([]);

    // The 10:00 activity moves above the 09:00 one: 09:00 now starts before 10:00 and is cleared.
    const swap = moveInDay(all, day, 1, -1);
    expect(swap).toEqual(['other', 'b', 'a', 'c']);
    expect(ids(clearedTimes(all, swap ?? [], zone))).toEqual(['a']);

    expect(moveInDay(all, day, 0, -1)).toBeNull();
    expect(withDayOrder(all, [c, a, b])).toEqual(['other', 'c', 'a', 'b']);
  });
});

describe('drag and drop', () => {
  it('drags within a day to any place, keeping other days in theirs', () => {
    const a = activity('a', 0, null);
    const other = activity('other', 1, null, { scheduled_date: '2027-01-11' });
    const b = activity('b', 2, null);
    const c = activity('c', 3, null);
    const all = [a, other, b, c];
    expect(dragInDay(all, [a, b, c], 0, 2)).toEqual(['b', 'other', 'c', 'a']);
    expect(dragInDay(all, [a, b, c], 2, 0)).toEqual(['c', 'other', 'a', 'b']);
    expect(dragInDay(all, [a, b, c], 1, 1)).toBeNull();
  });

  it('moves a timed activity to another day at the same local time and length', () => {
    const timed = activity('t', 0, '09:30', { ends_at: '2027-01-10T11:00:00+07:00' });
    const change = changeToDay(timed, '2027-01-12', zone);
    expect(change.startsAt).toBe('2027-01-12T02:30:00.000Z');
    expect(change.endsAt).toBe('2027-01-12T04:00:00.000Z');
    expect(change.scheduledDate).toBeUndefined();
  });

  it('moves a day-only activity by its date and drops it between others', () => {
    const loose = activity('loose', 0, null);
    expect(changeToDay(loose, '2027-01-12', zone)).toEqual({
      scheduledDate: '2027-01-12',
      startsAt: null,
      endsAt: null,
    });
    const x = activity('x', 1, null, { scheduled_date: '2027-01-12' });
    const y = activity('y', 2, null, { scheduled_date: '2027-01-12' });
    expect(insertInDay([loose, x, y], [x, y], loose, 1)).toEqual(['x', 'loose', 'y']);
  });

  it('previews the new order, cleared times and a changed day before the server answers', () => {
    const a = activity('a', 0, '10:00');
    const b = activity('b', 1, '08:00');
    const plan = { activities: [a, b] } as Parameters<typeof previewMove>[0];
    const next = previewMove(
      plan,
      {
        order: ['b', 'a'],
        cleared: [a],
        changed: { id: 'b', change: { scheduledDate: '2027-01-12', startsAt: null, endsAt: null } },
      },
      zone,
    );
    const [first, second] = next.activities;
    expect(first).toMatchObject({
      id: 'a',
      position: 1,
      starts_at: null,
      scheduled_date: '2027-01-10',
    });
    expect(second).toMatchObject({
      id: 'b',
      position: 0,
      starts_at: null,
      scheduled_date: '2027-01-12',
    });
  });
});

describe('trip time zone', () => {
  it.each([
    ['Asia/Ho_Chi_Minh', '2026-04-10', '+07:00', 24],
    ['Asia/Tokyo', '2026-04-10', '+09:00', 24],
    ['Europe/London', '2026-03-29', '+00:00', 23],
    ['Europe/London', '2026-10-25', '+01:00', 25],
  ] as const)('round-trips %s on %s as one local day', (timezone, day, offset, hours) => {
    const range = tripRange(day, day, timezone);
    expect(range.start_at).toBe(day + 'T00:00:00' + offset);
    expect(Date.parse(range.end_at) - Date.parse(range.start_at)).toBe(hours * 3600000);
    expect(tripDates({ ...range, timezone })).toEqual([day]);
  });
  it('rejects skipped clocks and uses the first occurrence of a repeated time', () => {
    const london = 'Europe/London';
    const end = '2026-03-30T00:00:00+01:00';
    for (const fields of [
      { day: '2026-03-29', start: '01:15', end: '03:15' },
      { day: '2026-03-29', start: '00:15', end: '01:15' },
    ]) {
      expect(validSlot(fields, london, slot(fields, london, end), end)).toBe(false);
    }
    expect(zonedInstant('2026-10-25', '01:30', london)).toBe('2026-10-25T00:30:00.000Z');
  });
});

describe('order suggestion', () => {
  const beach: Coordinate = { latitude: 16.0544, longitude: 108.2478 };
  const hills: Coordinate = { latitude: 15.9977, longitude: 107.988 };
  const at = new Map<string, Coordinate>();
  const placed = (id: string, position: number, point: Coordinate) => {
    at.set(id, point);
    return activity(id, position, null);
  };
  const pointOf = (item: Activity) => at.get(item.id) ?? null;

  it('keeps the first place and stops going back and forth', () => {
    const day = [
      placed('swim', 0, beach),
      placed('breakfast', 1, hills),
      placed('cable', 2, hills),
      placed('lunch', 3, beach),
      activity('shopping', 4, null),
    ];
    const suggestion = suggestDayOrder(day, pointOf);
    expect(ids(suggestion?.order ?? [])).toEqual([
      'swim',
      'lunch',
      'breakfast',
      'cable',
      'shopping',
    ]);
    expect(suggestion?.suggestedKm).toBeCloseTo(pathKm([beach, hills]), 5);
    expect(suggestion?.currentKm).toBeCloseTo(pathKm([beach, hills, beach]), 5);
  });

  it('suggests nothing for short days or orders that are already good', () => {
    expect(suggestDayOrder([placed('x', 0, beach), placed('y', 1, hills)], pointOf)).toBeNull();
    expect(
      suggestDayOrder(
        [placed('p', 0, beach), placed('q', 1, beach), placed('r', 2, hills)],
        pointOf,
      ),
    ).toBeNull();
  });
});

describe('activity schedule edits', () => {
  const fields = { day: '2027-01-10', start: '09:00', end: '' };
  it('keeps explicit elapsed minutes overnight, rejects invalid and out-of-trip durations', () => {
    const end = '2027-01-10T17:00:00Z';
    const overnight = { ...fields, start: '23:30', duration: '90' };
    const timed = slot(overnight, zone, end);
    expect(timed?.endsAt).toBe('2027-01-10T18:00:00.000Z');
    expect(validSlot(overnight, zone, timed, end)).toBe(false);
    expect(validSlot(overnight, zone, timed, '2027-01-11T17:00:00Z')).toBe(true);
    for (const duration of ['0', '', '-10', '1.2', '1e99']) {
      const input = { ...fields, duration };
      expect(validSlot(input, zone, slot(input, zone, end), end)).toBe(false);
    }
  });

  it('sends nothing when the day and times are unchanged', () => {
    expect(scheduleChange(fields, { ...fields }, zone, '2027-01-12T00:00:00+07:00')).toEqual({});
  });

  it('turns a day and times into instants, overnight when the end is earlier', () => {
    expect(slot({ ...fields, end: '01:00' }, zone, '2027-01-12T17:00:00Z')).toEqual({
      startsAt: '2027-01-10T02:00:00.000Z',
      endsAt: '2027-01-10T18:00:00.000Z',
    });
    // Without an end the slot is an hour, never past the trip's end.
    expect(slot({ ...fields, start: '23:30' }, zone, '2027-01-10T17:00:00Z')?.endsAt).toBe(
      '2027-01-10T17:00:00.000Z',
    );
  });

  it('clears the times for a day-only activity, and everything without a day', () => {
    const day = { day: '2027-01-11', start: '', end: '' };
    expect(scheduleChange(fields, day, zone, '2027-01-12T00:00:00Z')).toEqual({
      scheduledDate: '2027-01-11',
      startsAt: null,
      endsAt: null,
    });
    expect(
      scheduleChange(fields, { day: '', start: '', end: '' }, zone, '2027-01-12T00:00:00Z'),
    ).toEqual({ scheduledDate: null, startsAt: null, endsAt: null });
  });
});

describe('dress ideas', () => {
  it('matches places as whole words without diacritics', () => {
    expect(plainText('Đà Nẵng – Hội An!')).toBe(' da nang hoi an ');
    expect(dressRegion(['Phố cổ Hội An'])).toBe('central');
    expect(dressRegion(['Somewhere'], 21.03)).toBe('north');
    expect(dressRegion([])).toBeNull();
  });

  it('guesses typical weather by region and month', () => {
    expect(dressWeather('central', 12)).toBe('rainy');
    expect(dressWeather('north', 1)).toBe('cold');
    expect(dressWeather('highland', 6)).toBe('cool');
    expect(dressWeather(null, 6)).toBe('hot');
  });

  it('puts the weather idea first, then the places mentioned', () => {
    expect(
      dressIdeas('rainy', ['Tắm biển Mỹ Khê', 'Thả hoa đăng phố cổ']).map((i) => i.id),
    ).toEqual(['rainy', 'beach', 'oldTown']);
    // "hue" inside another word ("thuế") is not the city of Huế.
    expect(dressIdeas('hot', ['Nộp thuế']).map((idea) => idea.id)).toEqual(['hot']);
    expect(dressIdeas('hot', ['Đại Nội Huế']).map((idea) => idea.id)).toEqual(['hot', 'hue']);
  });
});

describe('pins', () => {
  it('reads, writes and splits coordinates like the API stores them', () => {
    expect(parseDegrees(' 16,0544 ', 90)).toBe(16.0544);
    expect(parseDegrees('91', 90)).toBeNull();
    expect(parseDegrees('abc', 180)).toBeNull();
    expect(formatDegrees(108.2)).toBe('108.2');
    expect(formatDegrees(16.12345678)).toBe('16.123457');
    expect(formatDegrees(-0.0000001)).toBe('0');
    expect(splitPair('16.0717, 108.2264')).toEqual(['16.0717', '108.2264']);
    expect(splitPair('16.07')).toBeNull();
    expect(inVietnam({ latitude: 16, longitude: 108 })).toBe(true);
    expect(inVietnam({ latitude: 13.75, longitude: 100.5 })).toBe(false);
  });
});

describe('server suggestions', () => {
  it('reads either one reason or a list, and blocks items already in the plan', () => {
    const read = readSuggestions({
      id: 'r1',
      status: 'PREVIEWED',
      base_plan_version: 4,
      can_apply: true,
      expires_at: '2027-01-01T00:00:00Z',
      items: [
        {
          id: 'a'.repeat(24),
          kind: 'PACKING',
          packing_item: { name: 'Áo mưa', quantity: '2' },
          reason: 'Trời mưa',
          warnings: [],
        },
        {
          id: 'b'.repeat(24),
          kind: 'DRESS_CODE',
          dress_code: { label: 'Áo dài', description: 'Trắng', activity_id: 'act' },
          reasons: ['Phố cổ', 'Buổi tối'],
          warnings: ['ALREADY_IN_PLAN'],
        },
        { id: 'c'.repeat(24), kind: 'OTHER' },
      ],
      warnings: ['WEATHER_UNAVAILABLE'],
      sources: [{ provider: 'OPEN_METEO', attribution: [{ text: 'Open-Meteo', url: 'http://x' }] }],
      applied: null,
    });
    expect(read.items.map((item) => [item.title, item.quantity, item.reasons])).toEqual([
      ['Áo mưa', '2', ['Trời mưa']],
      ['Áo dài', null, ['Phố cổ', 'Buổi tối']],
    ]);
    expect(read.items.map(canAdd)).toEqual([true, false]);
    expect(read.items[1]?.activityId).toBe('act');
    // Only https credits are linked.
    expect(read.sources[0]?.credits).toEqual([]);
  });
});
