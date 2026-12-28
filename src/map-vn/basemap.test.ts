import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { vietnamStyle } from './basemap.mjs';
import data from './vietnam.json';

describe('Vietnam basemap release', () => {
  it('pins the same style, data and filters as the mobile bundle', () => {
    const style = vietnamStyle(data);
    expect(createHash('sha256').update(JSON.stringify(style)).digest('hex')).toBe(
      '78a2fa921a97d909b4fc88e671969fa50c51f55c5646cb91128043d7cde82711',
    );
    expect(style.layers.some((layer) => layer.type === 'raster')).toBe(false);
    for (const layer of style.layers) {
      if (!('source' in layer) || layer.source !== 'openmaptiles') continue;
      if (layer.type === 'symbol' || layer['source-layer'] === 'boundary') {
        expect(JSON.stringify(layer.filter)).toContain('"distance"');
      }
    }
  });

  it('rejects version drift, new provider layers and a changed place, even with the same count', () => {
    expect(() => vietnamStyle({ ...data, version: 'old' })).toThrow();
    const added = structuredClone(data);
    added.base.layers.push(added.base.layers[0]!);
    expect(() => vietnamStyle(added)).toThrow();
    const changed = structuredClone(data);
    changed.places[49]![1] = 'unknown';
    expect(() => vietnamStyle(changed)).toThrow();
  });
});
