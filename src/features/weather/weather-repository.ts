import type { operations } from '@/lib/api/generated/travel-weather';
import { apiRequest } from '@/lib/api/client';

// Today and the following 15 days.
export const FORECAST_DAYS = 16;

type Response = operations['getTravelWeather']['responses'][200]['content']['application/json'];

/** One hour of a forecast day, in Vietnam time. */
export interface HourlyForecast {
  /** 0..23 */
  hour: number;
  temperatureC: number;
  /** 0..1 */
  rain: number;
  /** WMO weather code; null when the provider gave none. */
  code: number | null;
  /** Between sunrise and sunset; null when the provider did not say. */
  day: boolean | null;
}

export interface DailyForecast {
  /** Calendar date (YYYY-MM-DD). */
  date: string;
  maxC: number | null;
  minC: number | null;
  /** 0..1. For an observed day: 1 when it rained (at least 1 mm), 0 when it stayed dry. */
  rain: number | null;
  uv: number | null;
  /** The day by the hour, earliest first; absent for a past day or from an older server. */
  hours?: HourlyForecast[];
  /** A past day: measured weather from the provider's archive, not a forecast. */
  observed?: boolean;
}

/** The server's mark on a past day's answer: observed weather, not a forecast. */
export const HISTORICAL_OBSERVATION = 'HISTORICAL_OBSERVATION';

export interface Credit {
  text: string;
  url?: string;
}

export interface WeatherResult {
  /** null when the date is beyond the forecast window, or a past day has no observation yet. */
  forecast: DailyForecast | null;
  /** A cached forecast served while the provider was unreachable. */
  stale: boolean;
  credits: Credit[];
}

export interface WeatherRepository {
  /**
   * Daily forecast for one point, or the observed weather for a past day; signed-in users only
   * (shares the 60/min travel bucket).
   */
  forecast(
    point: { latitude: number; longitude: number },
    date: string,
    signal?: AbortSignal,
  ): Promise<WeatherResult>;
}

export function createApiWeatherRepository(): WeatherRepository {
  return {
    async forecast({ latitude, longitude }, date, signal) {
      const { data, meta } = await apiRequest<Response['data']>('/travel/weather', {
        query: { date, latitude, longitude },
        signal,
      });
      const info = meta as NonNullable<Response['meta']>;
      const observed = (info.warnings ?? []).includes(HISTORICAL_OBSERVATION);
      return {
        forecast: data
          ? {
              date: data.date ?? date,
              maxC: data.temperature_max_c ?? null,
              minC: data.temperature_min_c ?? null,
              rain: data.rain_probability ?? null,
              uv: data.uv_index ?? null,
              ...(data.hours?.length
                ? {
                    hours: data.hours.map((item) => ({
                      hour: item.hour,
                      temperatureC: item.temperature_c,
                      rain: item.rain_probability,
                      code: item.weather_code,
                      day: item.is_day,
                    })),
                  }
                : {}),
              ...(observed ? { observed } : {}),
            }
          : null,
        stale: info.stale === true,
        credits: (info.attribution ?? []).flatMap((item) =>
          item.text ? [{ text: item.text, url: item.url }] : [],
        ),
      };
    },
  };
}
