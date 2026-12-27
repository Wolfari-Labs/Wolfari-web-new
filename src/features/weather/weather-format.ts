import { useTranslation } from 'react-i18next';
import { daytimeRain } from './hourly';
import type { DailyForecast } from './weather-repository';

/** `rained` and `dry` describe an observed past day; the others a forecast. */
export type WeatherKind = 'rain' | 'cloud' | 'sun' | 'rained' | 'dry';

/**
 * The chance of rain a day is known by: that of its waking hours when the server knows the hours,
 * else the whole day's.
 */
export const dayRain = (forecast: DailyForecast) => daytimeRain(forecast.hours) ?? forecast.rain;

export function weatherKind(forecast: DailyForecast): WeatherKind {
  const rain = dayRain(forecast) ?? 0;
  if (forecast.observed) return rain >= 0.5 ? 'rained' : 'dry';
  return rain >= 0.6 ? 'rain' : rain >= 0.3 ? 'cloud' : 'sun';
}

export function temperatureRange(forecast: DailyForecast) {
  const { minC, maxC } = forecast;
  if (minC !== null && maxC !== null) return `${Math.round(minC)}–${Math.round(maxC)}°`;
  const one = maxC ?? minC;
  return one === null ? '—' : `${Math.round(one)}°`;
}

/**
 * Spoken / hover description: "Hội An · 24–31°C · 40% chance of rain · UV 8", or for a past day
 * "Hội An · 24–31°C · rained".
 */
export function useWeatherDescription() {
  const { t } = useTranslation();
  return (forecast: DailyForecast, place?: string) => {
    const rain = dayRain(forecast);
    return [
      place,
      t('weather.summary', { range: temperatureRange(forecast) }),
      rain !== null &&
        (forecast.observed
          ? t(rain >= 0.5 ? 'weather.observed.rained' : 'weather.observed.dry')
          : t('weather.rain', { percent: Math.round(rain * 100) })),
      forecast.uv !== null && t('weather.uv', { uv: Math.round(forecast.uv) }),
    ]
      .filter(Boolean)
      .join(' · ');
  };
}
