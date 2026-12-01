import { calendarDay, tripDayCount } from '@/lib/format';
import type { Trip } from './trips-repository';

const order = { ONGOING: 0, UPCOMING: 1, COMPLETED: 2, ARCHIVED: 3 };

export function orderTrips(trips: Trip[]) {
  return [...trips].sort((first, second) => {
    const rank = order[first.lifecycle] - order[second.lifecycle];
    const date = Date.parse(first.start_at) - Date.parse(second.start_at);
    return rank || (order[first.lifecycle] < 2 ? date : -date);
  });
}

export function foldText(value: string) {
  return value.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
}

const destinations = {
  'da nang': 'danang',
  'hoi an': 'hoian',
  'ha giang': 'hagiang',
  'phu quoc': 'phuquoc',
  'ha noi': 'hanoi',
  'ha long': 'halong',
  'ninh binh': 'ninhbinh',
  'da lat': 'dalat',
  'cao bang': 'caobang',
  'sai gon': 'saigon',
  hue: 'hue',
};
const scenery = [
  'terraces',
  'halong-drone',
  'ninhbinh-canoe',
  'hoian-street',
  'dalat-street',
] as const;

export function fallbackPhoto(trip: Trip) {
  const name = foldText(trip.name);
  const destination = Object.entries(destinations).find(([place]) => name.includes(place));
  const index = Array.from(trip.id).reduce(
    (hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0,
    0,
  );
  return destination?.[1] ?? scenery[index % scenery.length];
}

export type Countdown =
  | { kind: 'ongoing'; day: number; total: number }
  | { kind: 'today' | 'tomorrow' | 'done' | 'archived' }
  | { kind: 'days' | 'months' | 'years'; count: number };

/** How far away a trip is, counted in whole calendar days in the trip's own time zone. */
export function tripCountdown(trip: Trip, now = new Date()): Countdown {
  if (trip.lifecycle === 'ARCHIVED') return { kind: 'archived' };
  if (trip.lifecycle === 'COMPLETED') return { kind: 'done' };
  const total = tripDayCount(trip.start_at, trip.end_at, trip.timezone);
  const diff = Math.round(
    (calendarDay(new Date(trip.start_at), trip.timezone) - calendarDay(now, trip.timezone)) /
      86_400_000,
  );
  if (trip.lifecycle === 'ONGOING' || diff < 0)
    return { kind: 'ongoing', day: Math.min(total, Math.max(1, 1 - diff)), total };
  if (diff === 0) return { kind: 'today' };
  if (diff === 1) return { kind: 'tomorrow' };
  if (diff < 30) return { kind: 'days', count: diff };
  if (diff < 365) return { kind: 'months', count: Math.max(1, Math.round(diff / 30)) };
  return { kind: 'years', count: Math.max(1, Math.round(diff / 365)) };
}

/** Whole calendar days from today until the trip starts (0 on the day, negative once under way). */
export function daysUntilStart(trip: Trip, now = new Date()) {
  return Math.round(
    (calendarDay(new Date(trip.start_at), trip.timezone) - calendarDay(now, trip.timezone)) /
      86_400_000,
  );
}

/** Days actually spent travelling: whole finished trips plus the elapsed part of one under way. */
export function daysTravelled(trip: Trip, now = new Date()) {
  const countdown = tripCountdown(trip, now);
  if (countdown.kind === 'done') return tripDayCount(trip.start_at, trip.end_at, trip.timezone);
  if (countdown.kind === 'ongoing') return countdown.day;
  return 0;
}
