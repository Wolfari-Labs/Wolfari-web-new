const LOCALES: Record<string, string> = { vi: 'vi-VN', en: 'en-GB' };
const locale = (language: string) => LOCALES[language] ?? 'vi-VN';
/** The Intl locale for an app language. */
export const intlLocale = locale;

/**
 * Trip dates are stored as [start_at, end_at): the last day is the one before end_at.
 * Shown in the trip's own time zone, e.g. "20 – 23 thg 12, 2026".
 */
export function formatTripRange(
  startAt: string,
  endAt: string,
  timeZone: string,
  language: string,
) {
  const start = new Date(startAt);
  const last = new Date(Math.max(start.getTime(), new Date(endAt).getTime() - 1));
  const format = new Intl.DateTimeFormat(locale(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  });
  return format.formatRange(start, last);
}

/** The same dates with the year left out while it is this year's, e.g. "20 – 23 thg 12". */
export function formatTripDays(
  startAt: string,
  endAt: string,
  timeZone: string,
  language: string,
  now = new Date(),
) {
  const start = new Date(startAt);
  const last = new Date(Math.max(start.getTime(), new Date(endAt).getTime() - 1));
  const year = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone });
  if ([start, last].some((date) => year.format(date) !== year.format(now)))
    return formatTripRange(startAt, endAt, timeZone, language);
  return new Intl.DateTimeFormat(locale(language), {
    day: 'numeric',
    month: 'short',
    timeZone,
  }).formatRange(start, last);
}

/** Midnight UTC of the calendar day `value` falls on in `timeZone`, for whole-day arithmetic. */
export function calendarDay(value: Date, timeZone: string) {
  return Date.parse(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(value),
  );
}

/** Number of calendar days the trip covers in its time zone. */
export function tripDayCount(startAt: string, endAt: string, timeZone: string) {
  const first = calendarDay(new Date(startAt), timeZone);
  const last = calendarDay(new Date(new Date(endAt).getTime() - 1), timeZone);
  return Math.max(1, Math.round((last - first) / 86_400_000) + 1);
}

/** Short day and month, e.g. "20 thg 12" / "20 Dec". */
export function formatShortDate(value: string, timeZone: string, language: string) {
  return new Intl.DateTimeFormat(locale(language), {
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(new Date(value));
}

/** Compact VND for tight spaces, e.g. "15 Tr ₫" / "₫15M". */
export function formatCompactVnd(amount: string, language: string) {
  return new Intl.NumberFormat(locale(language), {
    style: 'currency',
    currency: 'VND',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(Number(amount));
}

/** Whole VND amounts arrive as decimal strings; keep them exact. */
export function formatVnd(amount: string | number | bigint, language: string) {
  return new Intl.NumberFormat(locale(language), {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(typeof amount === 'string' ? BigInt(amount) : amount);
}
