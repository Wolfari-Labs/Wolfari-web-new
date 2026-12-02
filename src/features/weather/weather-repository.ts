import type { operations } from '@/lib/api/generated/travel-weather';
import { apiRequest } from '@/lib/api/client';

type Response = operations['getTravelWeather']['responses'][200]['content']['application/json'];

export interface DailyForecast {
  /** Calendar date (YYYY-MM-DD). */
  date: string;
  maxC: number | null;
  minC: number | null;
  /** 0..1 */
  rain: number | null;
  uv: number | null;
}

export interface Credit {
  text: string;
  url?: string;
}

export interface WeatherResult {
  /** null when the date is outside the provider's forecast window. */
  forecast: DailyForecast | null;
  /** A cached forecast served while the provider was unreachable. */
  stale: boolean;
  credits: Credit[];
}

export interface WeatherRepository {
  /** Daily forecast for one point; signed-in users only (shares the 60/min travel bucket). */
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
      return {
        forecast: data
          ? {
              date: data.date ?? date,
              maxC: data.temperature_max_c ?? null,
              minC: data.temperature_min_c ?? null,
              rain: data.rain_probability ?? null,
              uv: data.uv_index ?? null,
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
