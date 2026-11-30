import { describe, expect, it } from 'vitest';
import { vi as vietnamese } from './vi';
import { en } from './en';

function leaves(value: unknown, prefix = ''): [string, unknown][] {
  if (typeof value !== 'object' || value === null) return [[prefix, value]];
  return Object.entries(value).flatMap(([key, child]) =>
    leaves(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe('translations', () => {
  it('have the same keys in Vietnamese and English and no empty strings', () => {
    const viLeaves = leaves(vietnamese);
    const enLeaves = leaves(en);
    expect(enLeaves.map(([key]) => key)).toEqual(viLeaves.map(([key]) => key));
    for (const [key, value] of [...viLeaves, ...enLeaves]) {
      expect(typeof value, key).toBe('string');
      expect(String(value).trim(), key).not.toBe('');
    }
  });
  it('use the same interpolation variables in both languages', () => {
    const variables = (text: unknown) =>
      [...String(text).matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort();
    const enMap = new Map(leaves(en));
    for (const [key, value] of leaves(vietnamese))
      expect(variables(enMap.get(key)), key).toEqual(variables(value));
  });
});
