import { describe, expect, it } from 'vitest';
import { airportDirectory, airportLabel, defaultAirports, searchAirports } from './airports';

describe('airport search', () => {
  it('matches names, aliases and codes without guessing from a prefix', () => {
    for (const text of ['tp.hcm', 'HCM', 'Sài Gòn', 'saigon', 'Tan Son Nhat', 'sgn']) {
      expect(searchAirports(defaultAirports, text).resolved).toBe('SGN');
    }
    expect(searchAirports(defaultAirports, 'Sân bay Đà Nẵng').resolved).toBe('DAD');
    expect(searchAirports(defaultAirports, 'hue').resolved).toBe('HUI');
    expect(searchAirports(defaultAirports, 'dan').resolved).toBe('');
    expect(searchAirports(defaultAirports, 'Da Nang extra').resolved).toBe('');
    expect(searchAirports(defaultAirports, 'Tokyo').resolved).toBe('');
    expect(searchAirports(defaultAirports, 'Tokyo').matches.map((a) => a.code)).toEqual([
      'HND',
      'NRT',
    ]);
  });

  it('prefers server labels, keeps familiar names and supports other airport codes', () => {
    const airports = airportDirectory([
      {
        code: 'SGN',
        city: 'Hồ Chí Minh',
        name: 'Tân Sơn Nhất',
        aliases: ['HCMC'],
        timezone: 'Asia/Ho_Chi_Minh',
      },
    ]);
    expect(airportLabel(airports, 'SGN')).toBe('Hồ Chí Minh (SGN)');
    expect(searchAirports(airports, 'HCMC').resolved).toBe('SGN');
    expect(searchAirports(airports, 'saigon').matches).toHaveLength(1);
    expect(searchAirports(airports, 'lax').resolved).toBe('LAX');
    expect(airportLabel(airports, 'LAX')).toBe('LAX');
  });
});
