import { describe, expect, it } from 'vitest';
import { clockOf } from '@/lib/clock';
import { dayOrder } from './itinerary-model';
import type { Activity } from './plan-repository';
import {
  applyShifts,
  estimateMinutes,
  inTimeOrder,
  land,
  mend,
  shiftsAllowed,
  shiftsFor,
  stillSaved,
  undoShifts,
  visitOf,
  type Visit,
} from './schedule-model';

const zone = 'Asia/Ho_Chi_Minh';
const none = () => 0;
const at = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
const visit = (id: string, start: string | null, length = 60): Visit => ({
  id,
  start: start === null ? null : at(start),
  length,
});
const read = (list: Visit[]) =>
  list.map(({ id, start }) => `${id} ${start === null ? '-' : clockOf(start)}`).join(', ');

describe('dropping an activity into a day', () => {
  const day = [visit('a', '08:00'), visit('b', '10:00'), visit('c', '14:00')];

  it('keeps its own time when it still fits between its new neighbours', () => {
    const result = land({ day, moving: visit('x', '12:00'), index: 2, travel: none });
    expect(read(result.list)).toBe('a 08:00, b 10:00, x 12:00, c 14:00');
    expect(result.later).toEqual([]);
  });

  it('starts right after the one before it, travel included, when its time does not fit', () => {
    const result = land({ day, moving: visit('x', '19:00', 45), index: 2, travel: () => 20 });
    expect(read(result.list)).toBe('a 08:00, b 10:00, x 11:30, c 14:00');
  });

  it('goes just before the first activity of the day, but never before six', () => {
    expect(read(land({ day, moving: visit('x', '19:00'), index: 0, travel: none }).list)).toBe(
      'x 07:00, a 08:00, b 10:00, c 14:00',
    );
    const early = land({
      day: [visit('a', '06:30'), visit('b', '10:00')],
      moving: visit('x', '19:00'),
      index: 0,
      travel: none,
    });
    expect(read(early.list)).toBe('x 06:30, a 07:30, b 10:00');
  });

  it('pushes only the activities it reaches', () => {
    const result = land({ day, moving: visit('x', '19:00', 120), index: 1, travel: none });
    expect(read(result.list)).toBe('a 08:00, x 09:00, b 11:00, c 14:00');
    expect(result.later.map((item) => item.id)).toEqual(['b']);
  });

  it('leaves an existing clash further down the day alone', () => {
    const messy = [visit('a', '08:00'), visit('b', '14:00', 120), visit('c', '15:00')];
    const result = land({ day: messy, moving: visit('x', '10:00'), index: 1, travel: none });
    expect(read(result.list)).toBe('a 08:00, x 10:00, b 14:00, c 15:00');
  });

  it('takes its place by time when no slot was picked, e.g. dropped on a day button', () => {
    const result = land({ day, moving: visit('x', '12:15'), index: null, travel: none });
    expect(read(result.list)).toBe('a 08:00, b 10:00, x 12:15, c 14:00');
  });

  it('gives an activity without a time one only above a timed activity', () => {
    const free = visit('x', null);
    expect(read(land({ day, moving: free, index: 3, travel: none }).list)).toBe(
      'a 08:00, b 10:00, c 14:00, x -',
    );
    expect(read(land({ day, moving: free, index: 1, travel: none }).list)).toBe(
      'a 08:00, x 09:00, b 10:00, c 14:00',
    );
  });

  it('keeps the day but drops the time when nothing fits before midnight', () => {
    const late = [visit('a', '20:00', 180)];
    const result = land({ day: late, moving: visit('x', '09:00', 120), index: 1, travel: none });
    expect(result.full).toBe(true);
    expect(read(result.list)).toBe('a 20:00, x -');
  });

  it('never runs past the end of the trip, yet keeps a night that already did', () => {
    const last = land({
      day: [visit('a', '15:00')],
      moving: visit('x', '09:00', 120),
      index: 1,
      travel: none,
      to: at('17:00'),
    });
    expect(last.full).toBe(true);
    const night = land({
      day: [visit('a', '15:00')],
      moving: visit('x', '22:00', 600),
      index: 1,
      travel: none,
    });
    expect(read(night.list)).toBe('a 15:00, x 22:00');
  });
});

describe('ending a clash', () => {
  it('starts the first activity earlier when there is room after the one before it', () => {
    const day = [visit('a', '06:00', 120), visit('b', '09:30', 120), visit('c', '10:45')];
    expect(mend(day, ['b', 'c'], 0, () => 30)).toEqual({
      id: 'b',
      start: at('08:30'),
      earlier: true,
    });
  });

  it('otherwise starts the second one later, travel included', () => {
    const day = [visit('b', '10:30', 120), visit('c', '12:00', 90)];
    expect(mend(day, ['b', 'c'], 40, none)).toEqual({
      id: 'c',
      start: at('13:15'),
      earlier: false,
    });
  });

  it('suggests nothing when the day has no room left', () => {
    const day = [visit('b', '21:00', 120), visit('c', '22:00', 90)];
    expect(mend(day, ['b', 'c'], 0, none)).toBeNull();
  });

  it('puts timed activities in time order without moving the free ones', () => {
    expect(read(inTimeOrder([visit('a', '12:00'), visit('x', null), visit('b', '08:00')]))).toBe(
      'b 08:00, x -, a 12:00',
    );
  });
});

const activity = (id: string, position: number, over: Partial<Activity> = {}) =>
  ({
    id,
    title: id,
    activity_type: 'OTHER',
    scheduled_date: '2026-12-21',
    starts_at: null,
    ends_at: null,
    selected_location_id: null,
    position,
    ...over,
  }) as Activity;
const timed = (id: string, position: number, date: string, start: string, end: string) =>
  activity(id, position, {
    scheduled_date: null,
    starts_at: `${date}T${start}:00+07:00`,
    ends_at: `${date}T${end}:00+07:00`,
  });

describe('saving a move', () => {
  const plan = [
    timed('a', 0, '2026-12-21', '08:00', '09:00'),
    timed('b', 1, '2026-12-21', '10:00', '11:00'),
    activity('free', 2),
    timed('c', 3, '2026-12-22', '09:00', '10:00'),
  ];
  const visits = (...ids: string[]) =>
    ids.map((id) =>
      visitOf(
        plan.find((item) => item.id === id)!,
        zone,
      ),
    );

  it('writes the moved activity first, then the ones it pushed', () => {
    const day = visits('a', 'b');
    const result = land({ day, moving: visits('c')[0]!, index: 1, travel: () => 15 });
    const allTimed = plan.filter((item) => item.id !== 'free');
    const shifts = shiftsFor(allTimed, '2026-12-21', result.list, 'c', zone);
    expect(shifts).toEqual([
      {
        id: 'c',
        change: { startsAt: '2026-12-21T02:15:00.000Z', endsAt: '2026-12-21T03:15:00.000Z' },
      },
      {
        id: 'b',
        change: { startsAt: '2026-12-21T03:30:00.000Z', endsAt: '2026-12-21T04:30:00.000Z' },
      },
    ]);
    expect(applyShifts(allTimed, shifts).find((item) => item.id === 'c')).toMatchObject({
      starts_at: '2026-12-21T02:15:00.000Z',
      scheduled_date: null,
    });
  });

  it('keeps an activity without a time below the timed ones', () => {
    const day = visits('a', 'b', 'free');
    const result = land({ day, moving: visits('c')[0]!, index: 1, travel: none });
    const shifts = shiftsFor(plan, '2026-12-21', result.list, 'c', zone);
    expect(shifts).toHaveLength(1);
    expect(shifts[0]?.change.position).toBe(1);
    const after = applyShifts(plan, shifts);
    expect(dayOrder(after).map((item) => item.id)).toEqual(['a', 'c', 'b', 'free']);
  });

  it('sends a position only when the times alone would not show the wanted order', () => {
    const [a, b, free] = visits('a', 'b', 'free');
    const shifts = shiftsFor(plan, '2026-12-21', [a!, b!, free!], 'free', zone);
    expect(shifts).toEqual([]);
    const onOtherDay = shiftsFor(plan, '2026-12-22', [free!, ...visits('c')], 'free', zone);
    expect(onOtherDay).toEqual([
      { id: 'free', change: { scheduledDate: '2026-12-22', startsAt: null, endsAt: null } },
    ]);
    const swapped = [activity('x', 0), activity('y', 1)];
    const list = [visitOf(swapped[1]!, zone), visitOf(swapped[0]!, zone)];
    const moved = shiftsFor(swapped, '2026-12-21', list, 'y', zone);
    expect(moved).toEqual([{ id: 'y', change: { position: 0 } }]);
    expect(applyShifts(swapped, moved).map((item) => item.id)).toEqual(['y', 'x']);
  });

  it('undoes exactly what was saved, unless somebody edited it since', () => {
    const shifts = [
      {
        id: 'free',
        change: { scheduledDate: '2026-12-22', startsAt: null, endsAt: null, position: 3 },
      },
      {
        id: 'b',
        change: { startsAt: '2026-12-21T04:00:00.000Z', endsAt: '2026-12-21T05:00:00.000Z' },
      },
    ];
    const saved = applyShifts(plan, shifts);
    expect(stillSaved(saved, shifts)).toBe(true);
    const back = applyShifts(saved, undoShifts(plan, shifts));
    const times = (list: Activity[]) =>
      list.map((item) => [item.id, item.position, item.starts_at, item.scheduled_date]);
    expect(times(back)).toEqual(times(plan));
    const edited = saved.map((item) =>
      item.id === 'b' ? { ...item, starts_at: '2026-12-21T06:00:00.000Z' } : item,
    );
    expect(stillSaved(edited, shifts)).toBe(false);
  });

  it('refuses times outside the trip', () => {
    const trip = { start_at: '2026-12-21T00:00:00+07:00', end_at: '2026-12-22T18:00:00+07:00' };
    const move = (startsAt: string, endsAt: string) => [{ id: 'c', change: { startsAt, endsAt } }];
    const inside = move('2026-12-22T09:00:00.000Z', '2026-12-22T11:00:00.000Z');
    const outside = move('2026-12-22T10:30:00.000Z', '2026-12-22T11:30:00.000Z');
    expect(shiftsAllowed(inside, '2026-12-22', zone, trip)).toBe(true);
    expect(shiftsAllowed(outside, '2026-12-22', zone, trip)).toBe(false);
  });
});

it('estimates travel by mode', () => {
  const [from, to] = [
    { latitude: 16.06, longitude: 108.22 },
    { latitude: 15.88, longitude: 108.33 },
  ];
  expect(Math.round(estimateMinutes(from!, to!, 'DRIVING'))).toBeGreaterThan(35);
  expect(estimateMinutes(from!, to!, 'WALKING')).toBeGreaterThan(
    estimateMinutes(from!, to!, 'CYCLING'),
  );
});
