import type { TFunction } from 'i18next';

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

export function formatDuration(seconds: number, t: TFunction) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  if (!hours) return t('itinerary.duration.minutes', { minutes });
  return t('itinerary.duration.hours', { hours, minutes: String(minutes % 60).padStart(2, '0') });
}

export function formatDistance(meters: number) {
  if (meters < 1000) return `${Math.round(meters)} m`;
  const km = meters / 1000;
  return `${km >= 100 ? Math.round(km) : Math.round(km * 10) / 10} km`;
}
