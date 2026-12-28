import { describe, expect, it } from 'vitest';
import { coinsIn, coinValue, SLOTS } from './fund-motion';

describe('coins in the jar', () => {
  it('are worth more as the fund grows, so they always fit', () => {
    for (const amount of [980_000n, 2_200_000n, 5_200_000n, 48_000_000n, 900_000_000n]) {
      const coins = coinsIn(amount, coinValue(amount));
      expect(coins, String(amount)).toBeGreaterThan(0);
      expect(coins, String(amount)).toBeLessThanOrEqual(SLOTS.length);
    }
    expect(coinsIn(980_000n, coinValue(980_000n))).toBe(20);
  });
  it('are none for an empty fund and never negative', () => {
    expect(coinsIn(0n, 50_000n)).toBe(0);
    expect(coinsIn(-1n, 50_000n)).toBe(0);
    expect(coinsIn(1n, 50_000n)).toBe(1);
  });
  it('lie inside the jar, each in its own place', () => {
    expect(new Set(SLOTS.map((slot) => `${slot.x}/${slot.y}`)).size).toBe(SLOTS.length);
    for (const slot of SLOTS) {
      expect(slot.x).toBeGreaterThanOrEqual(3);
      expect(slot.x + 8).toBeLessThanOrEqual(69);
    }
  });
});
