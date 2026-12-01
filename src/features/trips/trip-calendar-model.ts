import { TRIP_TIMEZONE, type Trip } from './trips-repository';

/** A calendar date, YYYY-MM-DD. */
export type Day = string;

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TRIP_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The calendar date `value` falls on in Vietnam. */
export function toDay(value: Date): Day {
  return dayFormat.format(value);
}

export function addDays(day: Day, count: number): Day {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function dayCount(first: Day, last: Day) {
  return Math.round((Date.parse(last) - Date.parse(first)) / 86_400_000) + 1;
}

/** First and last calendar day of a trip (the API end is midnight after the last day). */
export function tripSpan(trip: Trip): { first: Day; last: Day } {
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone: trip.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return {
    first: format.format(new Date(trip.start_at)),
    last: format.format(new Date(Date.parse(trip.end_at) - 1)),
  };
}

/** Weeks of a month, Monday first; null pads the days of other months. */
export function monthGrid(year: number, month: number): (Day | null)[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (Day | null)[] = Array.from({ length: lead }, () => null);
  for (let date = 1; date <= length; date += 1)
    cells.push(new Date(Date.UTC(year, month, date)).toISOString().slice(0, 10));
  while (cells.length % 7) cells.push(null);
  const weeks: (Day | null)[][] = [];
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));
  return weeks;
}

export function isWeekend(day: Day) {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 0 || weekday === 6;
}

export type HolidayId = 'newYear' | 'tet' | 'hungKings' | 'reunification' | 'labour' | 'national';
export interface Holiday {
  id: HolidayId;
  first: Day;
  last: Day;
}

/**
 * Lunar New Year's Day and the Hùng Kings day (10th of the 3rd lunar month) in the solar calendar.
 * These move every year; extend the table when a new year is needed.
 */
const LUNAR: Record<number, { tet: Day; hungKings?: Day }> = {
  2025: { tet: '2025-01-29', hungKings: '2025-04-07' },
  2026: { tet: '2026-02-17', hungKings: '2026-04-26' },
  2027: { tet: '2027-02-06', hungKings: '2027-04-16' },
  2028: { tet: '2028-01-26', hungKings: '2028-04-04' },
  2029: { tet: '2029-02-13' },
  2030: { tet: '2030-02-03' },
};

/** Vietnamese public holidays in a year. Tết covers New Year's Eve to the 4th day. */
export function holidaysOf(year: number): Holiday[] {
  const fixed = (id: HolidayId, monthDay: string, length = 1): Holiday => ({
    id,
    first: `${year}-${monthDay}`,
    last: addDays(`${year}-${monthDay}`, length - 1),
  });
  const lunar = LUNAR[year];
  const list: Holiday[] = [
    fixed('newYear', '01-01'),
    fixed('reunification', '04-30'),
    fixed('labour', '05-01'),
    fixed('national', '09-01', 2),
  ];
  if (lunar) {
    list.push({ id: 'tet', first: addDays(lunar.tet, -1), last: addDays(lunar.tet, 3) });
    if (lunar.hungKings)
      list.push({ id: 'hungKings', first: lunar.hungKings, last: lunar.hungKings });
  }
  return list.sort((first, second) => first.first.localeCompare(second.first));
}

/** Holidays that touch the year, including a Tết that starts the year before. */
export function holidayMap(year: number) {
  const map = new Map<Day, Holiday>();
  for (const holiday of [...holidaysOf(year - 1), ...holidaysOf(year)]) {
    for (let day = holiday.first; day <= holiday.last; day = addDays(day, 1)) map.set(day, holiday);
  }
  return map;
}

/** Solid tones for trip ranges, picked in order so neighbouring trips differ. */
export const TRIP_TONES = [
  { bar: 'bg-primary text-primary-foreground', dot: 'bg-primary' },
  { bar: 'bg-accent text-white', dot: 'bg-accent' },
  { bar: 'bg-info text-white', dot: 'bg-info' },
  { bar: 'bg-sun text-ink', dot: 'bg-sun' },
  { bar: 'bg-success text-white', dot: 'bg-success' },
  { bar: 'bg-warning text-white', dot: 'bg-warning' },
] as const;

export interface CalendarTrip {
  trip: Trip;
  first: Day;
  last: Day;
  tone: (typeof TRIP_TONES)[number];
}

/** Trips that touch the year, by start date, each with its colour. */
export function tripsInYear(trips: Trip[], year: number): CalendarTrip[] {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  return trips
    .filter((trip) => trip.lifecycle !== 'ARCHIVED')
    .map((trip) => ({ trip, ...tripSpan(trip) }))
    .filter((entry) => entry.first <= to && entry.last >= from)
    .sort((first, second) => first.first.localeCompare(second.first))
    .map((entry, index) => ({
      ...entry,
      tone: TRIP_TONES[index % TRIP_TONES.length] ?? TRIP_TONES[0],
    }));
}

/** Which trips cover each day. */
export function tripDayMap(trips: CalendarTrip[]) {
  const map = new Map<Day, CalendarTrip[]>();
  for (const entry of trips) {
    for (let day = entry.first; day <= entry.last; day = addDays(day, 1))
      map.set(day, [...(map.get(day) ?? []), entry]);
  }
  return map;
}

/** Days of the year spent on trips (overlaps counted once). */
export function daysAway(map: Map<Day, CalendarTrip[]>, year: number) {
  return [...map.keys()].filter((day) => day.startsWith(`${year}-`)).length;
}

export interface HolidayBlock {
  ids: HolidayId[];
  /** The holidays themselves. */
  first: Day;
  last: Day;
  /** The days off in a row, stretched over the weekend next to it. */
  from: Day;
  to: Day;
}

/** Holidays of the year joined when back to back (30/4 and 1/5), with adjacent weekends. */
export function holidayBlocks(year: number): HolidayBlock[] {
  const blocks: HolidayBlock[] = [];
  for (const holiday of holidaysOf(year)) {
    const previous = blocks.at(-1);
    if (previous && holiday.first <= addDays(previous.last, 1)) {
      previous.ids.push(holiday.id);
      if (holiday.last > previous.last) previous.last = holiday.last;
    } else {
      blocks.push({
        ids: [holiday.id],
        first: holiday.first,
        last: holiday.last,
        from: '',
        to: '',
      });
    }
  }
  for (const block of blocks) {
    let from = block.first;
    while (isWeekend(addDays(from, -1))) from = addDays(from, -1);
    let to = block.last;
    while (isWeekend(addDays(to, 1))) to = addDays(to, 1);
    block.from = from;
    block.to = to;
  }
  return blocks;
}

export function hasLunarDates(year: number) {
  return year in LUNAR;
}
