import { useTranslation } from 'react-i18next';
import type { DailyForecast } from './weather-repository';

export type WeatherKind = 'rain' | 'cloud' | 'sun';

export function weatherKind(forecast: DailyForecast): WeatherKind {
  const rain = forecast.rain ?? 0;
  return rain >= 0.6 ? 'rain' : rain >= 0.3 ? 'cloud' : 'sun';
}

export function temperatureRange(forecast: DailyForecast) {
  const { minC, maxC } = forecast;
  if (minC !== null && maxC !== null) return `${Math.round(minC)}–${Math.round(maxC)}°`;
  const one = maxC ?? minC;
  return one === null ? '—' : `${Math.round(one)}°`;
}

/** Spoken / hover description: "Hội An · 24–31°C · 40% chance of rain · UV 8". */
export function useWeatherDescription() {
  const { t } = useTranslation();
  return (forecast: DailyForecast, place?: string) =>
    [
      place,
      t('weather.summary', { range: temperatureRange(forecast) }),
      forecast.rain !== null && t('weather.rain', { percent: Math.round(forecast.rain * 100) }),
      forecast.uv !== null && t('weather.uv', { uv: Math.round(forecast.uv) }),
    ]
      .filter(Boolean)
      .join(' · ');
}
