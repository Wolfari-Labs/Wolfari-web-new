import { describe, expect, it } from 'vitest';
import { smoothPath, summarize, type ChartPoint } from './chart-model';

/** Every y the path names, end points and control points alike. */
const ys = (path: string) =>
  [...path.matchAll(/-?\d+(?:\.\d+)?,(-?\d+(?:\.\d+)?)/g)].map((match) => Number(match[1]));

describe('smoothPath', () => {
  it('curves through the points without going past them', () => {
    const path = smoothPath([
      [0, 0],
      [10, 10],
      [20, 10],
      [30, 0],
      [40, 5],
    ]);
    expect(path.startsWith('M0.0,0.0 C')).toBe(true);
    expect(path.endsWith(' 40.0,5.0')).toBe(true);
    // Monotone: the flat stretch stays flat and no control point leaves the data's range.
    expect(Math.max(...ys(path))).toBeLessThanOrEqual(10);
    expect(Math.min(...ys(path))).toBeGreaterThanOrEqual(0);
  });

  it('draws straight lines for one or two points and nothing for none', () => {
    expect(smoothPath([])).toBe('');
    expect(smoothPath([[1, 2]])).toBe('M1.0,2.0');
    expect(
      smoothPath([
        [0, 0],
        [5, 5],
      ]),
    ).toBe('M0.0,0.0 L5.0,5.0');
  });
});

describe('summarize', () => {
  const point = (at: number, price: number): ChartPoint => ({
    id: String(at),
    at,
    price,
    priceLabel: String(price),
    timeLabel: String(at),
    below: false,
  });

  it('finds the lowest and highest fares and the change since the first', () => {
    const summary = summarize([
      point(1, 1_500_000),
      point(2, 1_200_000),
      point(3, 1_650_000),
      point(4, 1_350_000),
    ]);
    expect(summary?.low.at).toBe(2);
    expect(summary?.high.at).toBe(3);
    expect(summary?.change).toBeCloseTo(-0.1);
    expect(summarize([])).toBeNull();
  });
});
