import type { TFunction } from 'i18next';
import i18n from '@/i18n';

const LOCALES: Record<string, string> = { vi: 'vi-VN', en: 'en-GB' };

/** A calendar date string (YYYY-MM-DD) as a short weekday and date, e.g. "T7, 20 thg 12". */
export function formatPlanDay(
  date: string,
  language: string,
  options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' },
) {
  return new Intl.DateTimeFormat(LOCALES[language] ?? 'vi-VN', {
    ...options,
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

/** "Thứ Hai, 21/12" / "Monday 21/12": how the itinerary names a day everywhere. */
export const longDay = (date: string, language: string) =>
  formatPlanDay(date, language, { weekday: 'long', day: 'numeric', month: 'numeric' });

export function formatDuration(seconds: number, t: TFunction) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  if (!hours) return t('itinerary.duration.minutes', { minutes });
  return t('itinerary.duration.hours', { hours, minutes: String(minutes % 60).padStart(2, '0') });
}

/** "850 m", "12,5 km" (vi) / "12.5 km" (en): one decimal under 100 km, in the app language. */
export function formatDistance(meters: number, language: string = i18n.language) {
  const number = (value: number, digits: number) =>
    new Intl.NumberFormat(LOCALES[language] ?? 'vi-VN', { maximumFractionDigits: digits }).format(
      value,
    );
  if (meters < 1000) return `${number(Math.round(meters), 0)} m`;
  const km = meters / 1000;
  return km >= 100 ? `${number(Math.round(km), 0)} km` : `${number(km, 1)} km`;
}
