import type { WeatherRepository } from './weather-repository';

/** Same reach as the real provider: today and the next 15 days. */
export const FORECAST_DAYS = 16;

function seed(text: string) {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash);
}

/**
 * Plausible offline forecasts: warmer in the south, cooler up north, varying by day.
 * Deterministic, so the same place and day always read the same.
 */
export function createMockWeatherRepository(): WeatherRepository {
  return {
    async forecast({ latitude, longitude }, date) {
      const today = new Date().toISOString().slice(0, 10);
      const days = (Date.parse(date) - Date.parse(today)) / 86_400_000;
      const credits = [{ text: 'Open-Meteo (dữ liệu mô phỏng)', url: 'https://open-meteo.com/' }];
      if (days < 0 || days >= FORECAST_DAYS) return { forecast: null, stale: false, credits };
      const noise = seed(`${date}|${latitude.toFixed(2)}|${longitude.toFixed(2)}`);
      const max = Math.round(34 - (latitude - 9) * 0.6 + (noise % 5) - 2);
      return {
        forecast: {
          date,
          maxC: max,
          minC: max - 6 - (noise % 3),
          rain: ((noise >> 3) % 10) / 10,
          uv: Math.max(1, 11 - Math.round((latitude - 9) / 3) - ((noise >> 5) % 3)),
        },
        stale: false,
        credits,
      };
    },
  };
}
