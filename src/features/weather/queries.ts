import { useQueries } from '@tanstack/react-query';
import { useRepositories } from '@/app/repositories';
import { localDate } from '@/features/plan/itinerary-model';
import type { Coordinate } from '@/features/plan/plan-repository';
import { FORECAST_DAYS } from './weather-repository.mock';

/** Dates the provider can forecast: today (in the trip's time zone) and the next 15 days. */
export function inForecastWindow(date: string, timeZone: string, now = Date.now()) {
  const today = Date.parse(localDate(new Date(now), timeZone));
  const day = Date.parse(date);
  return day >= today && day < today + FORECAST_DAYS * 86_400_000;
}

/** Days before today, whose observed weather the provider's archive keeps. */
export function isPastDay(date: string, timeZone: string, now = Date.now()) {
  return date < localDate(new Date(now), timeZone);
}

/** Dates worth asking about: the forecast window, and any past day (observed weather). */
export function hasWeather(date: string, timeZone: string, now = Date.now()) {
  return isPastDay(date, timeZone, now) || inForecastWindow(date, timeZone, now);
}

export interface ForecastRequest {
  date: string;
  point: Coordinate | null;
}

/**
 * One forecast per (point, date). Days beyond the forecast window or without a place are never
 * requested, so a far-off trip costs no calls. Forecasts change slowly: kept fresh for 3 hours.
 * Past days read the observed weather instead, which does not change: kept for a day.
 */
export function useForecasts(requests: ForecastRequest[], timeZone: string) {
  const { weather } = useRepositories();
  return useQueries({
    queries: requests.map(({ date, point }) => ({
      queryKey: [
        'weather',
        date,
        point?.latitude.toFixed(2) ?? '-',
        point?.longitude.toFixed(2) ?? '-',
      ] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => {
        // Only runs when enabled, which requires a point.
        if (!point) throw new Error('No place to forecast');
        return weather.forecast(point, date, signal);
      },
      enabled: Boolean(point) && hasWeather(date, timeZone),
      staleTime: (isPastDay(date, timeZone) ? 24 : 3) * 3_600_000,
      retry: false,
    })),
  });
}
