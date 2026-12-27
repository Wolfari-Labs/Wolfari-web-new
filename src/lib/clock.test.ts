import { describe, expect, it } from 'vitest';
import { clockOf, minutesBetween, minutesOf, readClock } from './clock';

describe('clock times', () => {
  it('reads a time the way people type it', () => {
    for (const [typed, clock] of [
      ['9', '09:00'],
      ['930', '09:30'],
      ['0930', '09:30'],
      ['9:30', '09:30'],
      ['9h30', '09:30'],
      ['9H', '09:00'],
      ['21.05', '21:05'],
      [' 00:00 ', '00:00'],
    ] as const)
      expect(readClock(typed), typed).toBe(clock);
    for (const typed of ['', '24:00', '9:60', '2460', 'chín giờ', '9:30 pm', '12345'])
      expect(readClock(typed), typed).toBeNull();
  });

  it('counts across midnight', () => {
    expect(minutesOf('23:30')).toBe(1410);
    expect(clockOf(1410 + 90)).toBe('01:00');
    expect(minutesBetween('23:30', '01:00')).toBe(90);
    expect(minutesBetween('08:00', '08:00')).toBe(1440);
  });
});
