import { useExpenses, useFund } from '@/features/fund/queries';
import { coordinate, groupByDay, localDate, tripDates } from '@/features/plan/itinerary-model';
import type { Activity, Plan } from '@/features/plan/plan-repository';
import { useForecasts } from '@/features/weather/queries';
import { dayRain } from '@/features/weather/weather-format';
import type { DailyForecast } from '@/features/weather/weather-repository';
import type { Trip } from './trips-repository';

/** The day the overview opens on: today while the trip is under way, else its first day. */
export function openingDay(trip: Trip, now = new Date()) {
  const dates = tripDates(trip);
  const today = localDate(now, trip.timezone);
  return dates.includes(today) ? today : (dates[0] ?? today);
}

/** Done when someone ticked it off, or when its time is over. */
export const isPast = (activity: Activity, now: number) =>
  activity.status === 'COMPLETED' ||
  Boolean(activity.ends_at && Date.parse(activity.ends_at) <= now);

/** Two activities show at a time: the one before `next` leads, so what comes next is in view. */
export const openingRow = (count: number, next: number) =>
  Math.max(0, Math.min(next - 1, count - 2));

/** How a section's own data arrived; anything but ready says so in place of the number. */
export type RowState = 'pending' | 'error' | 'ready';

export const rowState = (...queries: { isPending: boolean; isError: boolean }[]): RowState =>
  queries.some((query) => query.isError)
    ? 'error'
    : queries.some((query) => query.isPending)
      ? 'pending'
      : 'ready';

/** What the group spent: confirmed expenses only, the same ones the fund pays out. */
export function useSpending(trip: Trip) {
  const fund = useFund(trip.id);
  const expenses = useExpenses(trip.id, fund.data?.id);
  const confirmed = (expenses.data ?? []).filter((expense) => expense.status === 'CONFIRMED');
  return {
    fund,
    expenses,
    total: confirmed.reduce((sum, expense) => sum + BigInt(expense.amount), 0n),
  };
}

/**
 * The weather over the photo: that of `date`, or of every given day together once the trip is over.
 * Each day is read where the group is: the saved day anchor when the API supplies one, else the
 * day's first located place, else the trip's.
 */
export function useTripWeather(trip: Trip, plan: Plan | undefined, dates: string[]) {
  const days = plan ? groupByDay(plan, tripDates(trip), trip.timezone).days : null;
  const places = new Map(plan?.selected_locations.map((place) => [place.id, place]) ?? []);
  const forecasts = useForecasts(
    dates.map((date) => {
      const anchor = plan?.day_anchors?.find((item) => item.plan_date === date);
      const place = plan?.day_anchors
        ? places.get(anchor?.selected_location_id ?? '')
        : ((days?.get(date) ?? [])
            .map((activity) => places.get(activity.selected_location_id ?? ''))
            .find((item) => item && coordinate(item)) ??
          plan?.selected_locations.find((item) => coordinate(item)));
      return { date, point: place ? coordinate(place) : null };
    }),
    trip.timezone,
  );
  const results = forecasts.flatMap((query) => (query.data?.forecast ? [query.data] : []));
  const read = results.flatMap((result) => (result.forecast ? [result.forecast] : []));
  if (read.length === 0) return null;
  const low = read.flatMap((day) => (day.minC === null ? [] : [day.minC]));
  const high = read.flatMap((day) => (day.maxC === null ? [] : [day.maxC]));
  const [first] = read as [DailyForecast, ...DailyForecast[]];
  return {
    range: {
      ...first,
      minC: low.length ? Math.min(...low) : null,
      maxC: high.length ? Math.max(...high) : null,
    },
    /** Only a day still ahead has a chance of rain to speak of. */
    rain: read.length === 1 && !first.observed ? dayRain(first) : null,
    credits: results.find((result) => result.credits.length)?.credits ?? [],
    stale: results.some((result) => result.stale),
  };
}
