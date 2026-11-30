const LOCALES: Record<string, string> = { vi: 'vi-VN', en: 'en-GB' };
const locale = (language: string) => LOCALES[language] ?? 'vi-VN';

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

/** Number of calendar days the trip covers in its time zone. */
export function tripDayCount(startAt: string, endAt: string, timeZone: string) {
  const day = (value: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(value);
  const first = Date.parse(day(new Date(startAt)));
  const last = Date.parse(day(new Date(new Date(endAt).getTime() - 1)));
  return Math.max(1, Math.round((last - first) / 86_400_000) + 1);
}

/** Whole VND amounts arrive as decimal strings; keep them exact. */
export function formatVnd(amount: string | number | bigint, language: string) {
  return new Intl.NumberFormat(locale(language), {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(typeof amount === 'string' ? BigInt(amount) : amount);
}
