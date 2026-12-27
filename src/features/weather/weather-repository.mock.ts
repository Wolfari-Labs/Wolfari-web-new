import { FORECAST_DAYS, type HourlyForecast, type WeatherRepository } from './weather-repository';

function seed(text: string) {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return Math.abs(hash);
}

/** A day's hours that agree with its numbers: warmest at 14:00, wettest at an hour of its own. */
function hoursOf(minC: number, maxC: number, rain: number, noise: number): HourlyForecast[] {
  const wettest = 6 + ((noise >> 7) % 14);
  return Array.from({ length: 24 }, (_, hour) => {
    const warmth = (1 + Math.cos(((hour - 14) / 12) * Math.PI)) / 2;
    const chance = rain * Math.max(0.2, 1 - Math.abs(hour - wettest) / 6);
    return {
      hour,
      temperatureC: minC + (maxC - minC) * warmth,
      rain: Math.round(chance * 100) / 100,
      code: chance >= 0.6 ? 63 : chance >= 0.3 ? 3 : 1,
      day: hour >= 6 && hour < 18,
    };
  });
}

/**
 * Plausible offline forecasts: warmer in the south, cooler up north, varying by day.
 * Deterministic, so the same place and day always read the same. Past days come back as
 * observations, like the real archive: rained or not, and no UV.
 */
export function createMockWeatherRepository(): WeatherRepository {
  return {
    async forecast({ latitude, longitude }, date) {
      const today = new Date().toISOString().slice(0, 10);
      const days = (Date.parse(date) - Date.parse(today)) / 86_400_000;
      const credits = [{ text: 'Open-Meteo (dữ liệu mô phỏng)', url: 'https://open-meteo.com/' }];
      if (days >= FORECAST_DAYS) return { forecast: null, stale: false, credits };
      const noise = seed(`${date}|${latitude.toFixed(2)}|${longitude.toFixed(2)}`);
      const max = Math.round(34 - (latitude - 9) * 0.6 + (noise % 5) - 2);
      if (days < 0)
        return {
          forecast: {
            date,
            maxC: max,
            minC: max - 6 - (noise % 3),
            rain: (noise >> 3) % 10 >= 6 ? 1 : 0,
            uv: null,
            observed: true,
          },
          stale: false,
          credits,
        };
      const min = max - 6 - (noise % 3);
      const rain = ((noise >> 3) % 10) / 10;
      return {
        forecast: {
          date,
          maxC: max,
          minC: min,
          rain,
          uv: Math.max(1, 11 - Math.round((latitude - 9) / 3) - ((noise >> 5) % 3)),
          hours: hoursOf(min, max, rain, noise),
        },
        stale: false,
        credits,
      };
    },
  };
}
