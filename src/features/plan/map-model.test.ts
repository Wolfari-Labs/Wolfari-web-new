import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api/client';
import { detailOffset, groupMapPoints, mapRouteStatus, searchFrame, tripFrame } from './map-model';
import { serializedFrame, type BBox } from './plan-repository';

describe('initial trip camera', () => {
  const pin = { coordinate: { longitude: 108.22, latitude: 16.06 } };
  it('frames the service area without inventing a destination when no location is usable', () => {
    const frame = tripFrame([{ coordinate: null }], [], [], 360, 440, 0);
    expect(frame.bounds).toEqual([102, 6.5, 117.5, 23.5]);
    expect(searchFrame(frame.bounds)).toBeNull();
  });
  it('treats coincident pins as a single neighbourhood and ignores unsuccessful roads', () => {
    const detour = [pin.coordinate, { longitude: 109, latitude: 17 }];
    const frame = tripFrame([pin, pin], [detour], ['unavailable'], 390, 440, 0);
    expect(frame.bounds).toEqual([108.22, 16.06, 108.22, 16.06]);
    expect(frame.fitBoundsOptions.maxZoom).toBe(13);
  });
  it.each([
    [294, 294, 136],
    [364, 438, 92],
    [550, 804, 92],
    [806, 869, 0],
  ])('leaves space for toolbar rows and marker labels at %i by %i', (width, height, controls) => {
    const { padding } = tripFrame([pin], [], [], width, height, controls).fitBoundsOptions;
    expect(padding.top).toBeGreaterThanOrEqual(controls + 20);
    expect(padding.bottom).toBeGreaterThanOrEqual(76);
    expect(padding.left).toBeGreaterThanOrEqual(72);
    expect(padding.left + padding.right).toBeLessThan(width);
    expect(padding.top + padding.bottom).toBeLessThan(height);
  });
});

describe('map frame transport', () => {
  it.each<[BBox]>([
    [[105.8481, 21.0283, 105.8524, 21.0311]],
    [[108.201, 16.051, 108.204, 16.054]],
    [[108.200000001, 16.000000001, 108.200000002, 16.000000002]],
    [[-1.555555551, -1.333333333, 0.444444449, 0.666666667]],
    [[106, 14, 108, 16]],
  ])('preserves a positive, accepted wire frame for %j', (frame) => {
    const wire = serializedFrame(searchFrame(frame));
    expect(wire).not.toBeNull();
    const [w, s, e, n] = wire!.split(',').map(Number) as BBox;
    expect(e).toBeGreaterThan(w);
    expect(n).toBeGreaterThan(s);
    expect(e - w).toBeLessThanOrEqual(2);
    expect(n - s).toBeLessThanOrEqual(2);
  });
  it.each<[BBox | null]>([
    [null],
    [[100, 10, 104, 14]],
    [[180, 0, 181, 1]],
    [[2, 5, 2, 7]],
    [[0, 0, 1, Number.NaN]],
    [[1, 0, 0, 1]],
  ])('does not submit %j', (frame) => expect(searchFrame(frame)).toBeNull());
});

it('keeps the selected marker above narrow details or to their right in wide maps', () => {
  for (const [width, height] of [
    [326, 328],
    [366, 440],
    [354, 625],
    [552, 760],
    [850, 869],
  ] as const) {
    const [x, y] = detailOffset(width, height);
    const px = width / 2 + x,
      py = height / 2 + y;
    expect(px).toBeGreaterThan(16);
    expect(px).toBeLessThan(width - 50);
    expect(py).toBeGreaterThan(106);
    const top = height - 32 - Math.min((height + 24) / 2, height + 24 - 224);
    expect(px > 410 || py + 30 < top).toBe(true);
  }
});

it('retains each identity when grouping coincident hits at the current scale', () => {
  const points = [1, 1, 2, 3].map((x, i) => ({ id: i, coordinate: { latitude: 0, longitude: x } }));
  const groups = groupMapPoints(points, ({ longitude }) => ({ x: longitude * 25, y: 0 }));
  expect(groups.map((g) => g.map((p) => p.id))).toEqual([[0, 1, 2], [3]]);
  expect(groupMapPoints(points, ({ longitude }) => ({ x: longitude * 100, y: 0 }))).toHaveLength(3);
});

it('keeps a rate limit and a routing outage distinct from a completed search with no route', () => {
  const base = { isLoading: false, isError: false, error: null };
  expect(mapRouteStatus({ ...base, isLoading: true })).toBe('loading');
  expect(mapRouteStatus(base)).toBe('missing');
  expect(
    mapRouteStatus({ ...base, data: { leg: null, credits: [], stale: false, carEstimate: false } }),
  ).toBe('noRoute');
  for (const [status, label] of [
    [429, 'limited'],
    [503, 'unavailable'],
    [500, 'failed'],
  ] as const) {
    expect(
      mapRouteStatus({ ...base, isError: true, error: new ApiError({ status, code: 'test' }) }),
    ).toBe(label);
  }
});
