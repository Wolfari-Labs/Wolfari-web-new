import { formatVnd, intlLocale } from '@/lib/format';

/** A calendar day (YYYY-MM-DD) as written, e.g. "20 thg 12, 2026"; no time-zone shift. */
export function formatDay(day: string, language: string) {
  return new Intl.DateTimeFormat(intlLocale(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

/** A flight day with its weekday, e.g. "Thứ Ba, 5 thg 1"; the year only when it is far away. */
export function formatFlightDay(day: string, language: string, now = Date.now()) {
  const at = Date.parse(`${day}T00:00:00Z`);
  const text = new Intl.DateTimeFormat(intlLocale(language), {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    ...(Math.abs(at - now) > 300 * 86_400_000 ? { year: 'numeric' as const } : {}),
    timeZone: 'UTC',
  }).format(at);
  return text.charAt(0).toLocaleUpperCase(intlLocale(language)) + text.slice(1);
}

/** An instant in the trip's time zone, e.g. "14:05 3 thg 12". */
export function formatMoment(value: string | number, timeZone: string, language: string) {
  return new Intl.DateTimeFormat(intlLocale(language), {
    hour: '2-digit',
    minute: '2-digit',
    day: 'numeric',
    month: 'short',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(value));
}

/** An instant with its year, for stop times that may be months away. */
export function formatMomentLong(value: string | number, timeZone: string, language: string) {
  return new Intl.DateTimeFormat(intlLocale(language), {
    hour: '2-digit',
    minute: '2-digit',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(value));
}

export const money = (amount: string | number | bigint, language: string) =>
  formatVnd(amount, language);

/** Short VND for axis ticks, e.g. "1,5 Tr" / "1.5M". */
export function compactMoney(amount: number, language: string) {
  return new Intl.NumberFormat(intlLocale(language), {
    notation: 'compact',
    maximumFractionDigits: 2,
  }).format(amount);
}
