import { describe, expect, it } from 'vitest';
import { formatDistance } from './format';

describe('formatDistance', () => {
  it('uses the app language for the decimal mark', () => {
    expect(formatDistance(850, 'vi')).toBe('850 m');
    expect(formatDistance(28_460, 'vi')).toBe('28,5 km');
    expect(formatDistance(28_460, 'en')).toBe('28.5 km');
    expect(formatDistance(12_000, 'vi')).toBe('12 km');
    expect(formatDistance(1_234_000, 'vi')).toBe('1.234 km');
  });
});
