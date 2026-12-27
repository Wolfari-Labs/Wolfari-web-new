import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { session } from '@/lib/api/client';
import { hasWeather, isPastDay } from './queries';
import { createMockWeatherRepository } from './weather-repository.mock';
import { createApiWeatherRepository, HISTORICAL_OBSERVATION } from './weather-repository';
import { weatherKind } from './weather-format';

const zone = 'Asia/Ho_Chi_Minh';
const now = Date.parse('2026-12-02T05:00:00Z'); // 12:00 on 2 Dec in Vietnam
const fetchMock = vi.fn<typeof fetch>();

function reply(data: unknown, warnings: string[] = []) {
  return new Response(
    JSON.stringify({
      data,
      meta: {
        status: data ? 'SUCCESS' : 'NO_RESULT',
        provider: 'OPEN_METEO',
        stale: false,
        is_mock: false,
        warnings,
        attribution: [{ text: 'Weather data by Open-Meteo.com', url: 'https://open-meteo.com/' }],
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  session.clear();
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('which days have weather', () => {
  it('asks about any past day (observed) and the next 16 days (forecast), nothing further', () => {
    expect(isPastDay('2026-12-01', zone, now)).toBe(true);
    expect(isPastDay('2026-12-02', zone, now)).toBe(false);
    expect(hasWeather('2025-04-28', zone, now)).toBe(true);
    expect(hasWeather('2026-12-01', zone, now)).toBe(true);
    expect(hasWeather('2026-12-17', zone, now)).toBe(true);
    expect(hasWeather('2026-12-18', zone, now)).toBe(false);
  });
});

describe('past days', () => {
  it('reads an observation as such, from the server’s mark', async () => {
    fetchMock.mockResolvedValueOnce(
      reply(
        {
          date: '2026-10-02',
          temperature_max_c: 29,
          temperature_min_c: 23.5,
          rain_probability: 1,
          uv_index: null,
        },
        [HISTORICAL_OBSERVATION],
      ),
    );
    const result = await createApiWeatherRepository().forecast(
      { latitude: 10.2, longitude: 103.96 },
      '2026-10-02',
    );
    expect(result.forecast).toEqual({
      date: '2026-10-02',
      maxC: 29,
      minC: 23.5,
      rain: 1,
      uv: null,
      observed: true,
    });
    expect(weatherKind(result.forecast!)).toBe('rained');
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('date=2026-10-02');
  });

  it('keeps a forecast a forecast', async () => {
    fetchMock.mockResolvedValueOnce(
      reply({
        date: '2026-12-03',
        temperature_max_c: 31,
        temperature_min_c: 24,
        rain_probability: 0.7,
        uv_index: 9,
        hours: [
          { hour: 0, temperature_c: 24.2, rain_probability: 0, weather_code: 0, is_day: false },
          { hour: 9, temperature_c: 27, rain_probability: 0.7, weather_code: null, is_day: null },
        ],
      }),
    );
    const result = await createApiWeatherRepository().forecast(
      { latitude: 16.05, longitude: 108.2 },
      '2026-12-03',
    );
    expect(result.forecast?.observed).toBeUndefined();
    expect(result.forecast?.hours).toEqual([
      { hour: 0, temperatureC: 24.2, rain: 0, code: 0, day: false },
      { hour: 9, temperatureC: 27, rain: 0.7, code: null, day: null },
    ]);
    expect(weatherKind(result.forecast!)).toBe('rain');
  });

  it('works offline too: mock past days are observations without UV', async () => {
    const { forecast } = await createMockWeatherRepository().forecast(
      { latitude: 10.2, longitude: 103.96 },
      '2025-04-28',
    );
    expect(forecast).toMatchObject({ observed: true, uv: null });
    expect([0, 1]).toContain(forecast?.rain);
    expect(['rained', 'dry']).toContain(weatherKind(forecast!));
  });
});
