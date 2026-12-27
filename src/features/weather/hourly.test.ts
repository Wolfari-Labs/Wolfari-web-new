import { describe, expect, it } from 'vitest';
import {
  clock,
  daytimeRain,
  hourInVietnam,
  hourKind,
  hoursInWords,
  rainyParts,
  shownHours,
} from './hourly';
import { dayRain, weatherKind } from './weather-format';
import { createMockWeatherRepository } from './weather-repository.mock';
import type { HourlyForecast } from './weather-repository';

const hour = (at: number, rain: number, more: Partial<HourlyForecast> = {}): HourlyForecast => ({
  hour: at,
  temperatureC: 24,
  rain,
  code: 0,
  day: true,
  ...more,
});

describe('an hour’s sky', () => {
  it('follows the chance of rain first, then the provider’s code, then the light', () => {
    expect(hourKind(hour(9, 0))).toBe('sun');
    expect(hourKind(hour(18, 0, { day: false }))).toBe('night');
    expect(hourKind(hour(12, 0.1, { code: 3 }))).toBe('cloud');
    expect(hourKind(hour(20, 0.1, { code: 3, day: false }))).toBe('cloudNight');
    expect(hourKind(hour(15, 0.75, { code: null }))).toBe('rain');
    expect(hourKind(hour(15, 0.4, { code: 51 }))).toBe('rain');
    // Drizzle the provider itself hardly believes in is only cloud.
    expect(hourKind(hour(15, 0.1, { code: 51 }))).toBe('cloud');
  });
  it('tells day from night by the clock when the provider did not say', () => {
    expect(hourKind(hour(9, 0, { day: null }))).toBe('sun');
    expect(hourKind(hour(21, 0, { day: null }))).toBe('night');
  });
});

describe('a day in words', () => {
  // Hội An on 24 Dec 2026: wettest before dawn, dry from early afternoon.
  const day = [hour(4, 0.75), hour(7, 0.39), hour(10, 0.67), hour(13, 0.29), hour(23, 0.38)];

  it('names the wettest hour and when rain then lets up', () => {
    const words = hoursInWords(day);
    expect(words).toMatchObject({ dry: false, wettest: { hour: 4 }, drier: { hour: 13 } });
  });
  it('counts only the hours still to come', () => {
    expect(hoursInWords(day, 13)).toMatchObject({ wettest: { hour: 23 }, drier: undefined });
    expect(hoursInWords(day, 24)).toBeNull();
    expect(hoursInWords([])).toBeNull();
  });
  it('judges the day by its waking hours, and says which parts are rainy', () => {
    expect(daytimeRain(day)).toBe(0.67);
    expect(rainyParts(day)).toEqual(['morning']);
    expect(rainyParts([hour(11, 0.6), hour(14, 0.59), hour(21, 0.9), hour(22, 1)])).toEqual([
      'midday',
      'evening',
    ]);
    const forecast = { date: '2026-12-24', maxC: 27, minC: 23, rain: 0.75, uv: 6 };
    // Rain at four in the morning only: the day itself is sunny.
    const night = [hour(4, 0.75), hour(9, 0.1), hour(15, 0), hour(23, 0.7)];
    expect(weatherKind({ ...forecast, hours: night })).toBe('sun');
    expect(dayRain({ ...forecast, hours: night })).toBe(0.1);
    // Without hours, or with only those of the night, the whole day's number has to do.
    expect(weatherKind(forecast)).toBe('rain');
    expect(dayRain({ ...forecast, hours: [hour(4, 0.2)] })).toBe(0.75);
    expect(daytimeRain()).toBeNull();
    expect(rainyParts()).toEqual([]);
  });
  it('names the warmest hour of a dry day', () => {
    const dry = [hour(9, 0.1), hour(14, 0.2, { temperatureC: 31 }), hour(18, 0)];
    expect(hoursInWords(dry)).toMatchObject({ dry: true, warmest: { hour: 14 } });
  });
});

it('shows four hours of the day, in Vietnam time', () => {
  const all = Array.from({ length: 24 }, (_, at) => hour(at, 0));
  expect(shownHours(all).map((item) => clock(item.hour))).toEqual([
    '09:00',
    '12:00',
    '15:00',
    '18:00',
  ]);
  expect(hourInVietnam(Date.parse('2026-12-24T17:30:00Z'))).toBe(0);
  expect(hourInVietnam(Date.parse('2026-12-24T05:10:00Z'))).toBe(12);
});

it('makes sample hours that agree with the sample day', async () => {
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const { forecast } = await createMockWeatherRepository().forecast(
    { latitude: 15.88, longitude: 108.33 },
    tomorrow,
  );
  const hours = forecast!.hours!;
  expect(hours).toHaveLength(24);
  expect(Math.max(...hours.map((item) => item.rain))).toBe(forecast!.rain);
  expect(Math.max(...hours.map((item) => item.temperatureC))).toBe(forecast!.maxC);
  expect(Math.min(...hours.map((item) => item.temperatureC))).toBe(forecast!.minC);
});
