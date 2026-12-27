import type { HourlyForecast } from './weather-repository';

export type HourKind = 'sun' | 'night' | 'cloud' | 'cloudNight' | 'rain';

/** The hours a day's table shows; the sentence below it speaks for every hour. */
const SHOWN = [9, 12, 15, 18];
/** Below this chance of rain an hour counts as dry (the same line the daily forecast draws). */
const DRY = 0.3;
/** From this chance on, rain is likely. */
const LIKELY = 0.6;

export const shownHours = (hours: HourlyForecast[]) =>
  hours.filter(({ hour }) => SHOWN.includes(hour));

export const clock = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

/** WMO weather codes: 0 and 1 are clear, 2 to 48 cloud and fog, from 51 on something falls. */
export function hourKind({ hour, rain, code, day }: HourlyForecast): HourKind {
  const light = day ?? (hour >= 6 && hour < 18);
  if (rain >= LIKELY || (rain >= DRY && (code ?? 0) >= 51)) return 'rain';
  if (rain >= DRY || (code ?? 0) >= 2) return light ? 'cloud' : 'cloudNight';
  return light ? 'sun' : 'night';
}

/** The parts of a day people are out in; rain in the small hours spoils nobody's plans. */
const PARTS = [
  { part: 'morning', from: 6, to: 11 },
  { part: 'midday', from: 11, to: 14 },
  { part: 'afternoon', from: 14, to: 18 },
  { part: 'evening', from: 18, to: 22 },
] as const;
export type DayPart = (typeof PARTS)[number]['part'];

/** The highest chance of rain between 06:00 and 22:00; null without hours. */
export function daytimeRain(hours: HourlyForecast[] = []) {
  const out = hours.filter(({ hour }) => hour >= 6 && hour < 22);
  return out.length ? Math.max(...out.map(({ rain }) => rain)) : null;
}

/** The parts of the day in which rain is likely. */
export const rainyParts = (hours: HourlyForecast[] = []): DayPart[] =>
  PARTS.filter(({ from, to }) =>
    hours.some(({ hour, rain }) => hour >= from && hour < to && rain >= LIKELY),
  ).map(({ part }) => part);

/** The first of the hours that has the highest value. */
const peak = (hours: HourlyForecast[], of: (hour: HourlyForecast) => number) =>
  hours.reduce((best, hour) => (of(hour) > of(best) ? hour : best));

/**
 * What a day's hours add up to, from hour `from` on: when rain is most likely and when it then lets
 * up, or that the day stays dry and when it is warmest.
 */
export function hoursInWords(hours: HourlyForecast[], from = 0) {
  const ahead = hours.filter(({ hour }) => hour >= from);
  if (!ahead.length) return null;
  const wettest = peak(ahead, ({ rain }) => rain);
  if (wettest.rain < DRY)
    return { dry: true as const, warmest: peak(ahead, (h) => h.temperatureC) };
  return {
    dry: false as const,
    wettest,
    drier: ahead.find(({ hour, rain }) => hour > wettest.hour && rain < DRY),
  };
}

const vietnamHour = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Ho_Chi_Minh',
});

/** The hour it is in Vietnam, whose time every forecast is in. */
export const hourInVietnam = (now: number) => Number(vietnamHour.format(now));
