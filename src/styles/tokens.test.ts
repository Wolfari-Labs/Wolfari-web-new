import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/styles/index.css'), 'utf8');

function block(selector: string) {
  const start = css.indexOf(`${selector} {`);
  const end = css.indexOf('}', start);
  const tokens = new Map<string, string>();
  for (const match of css.slice(start, end).matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi))
    tokens.set(match[1]!, match[2]!);
  return tokens;
}
function luminance(hex: string) {
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** Text tokens and the backgrounds they are used on. */
const PAIRS: [string, string][] = [
  ['foreground', 'background'],
  ['foreground', 'surface'],
  ['muted-foreground', 'background'],
  ['muted-foreground', 'surface'],
  ['muted-foreground', 'surface-muted'],
  ['primary-foreground', 'primary'],
  ['primary', 'surface'],
  ['primary-soft-foreground', 'primary-soft'],
  ['accent-soft-foreground', 'accent-soft'],
  ['sun-soft-foreground', 'sun-soft'],
  ['success', 'success-soft'],
  ['warning', 'warning-soft'],
  ['danger', 'danger-soft'],
  ['danger', 'surface'],
  ['info', 'info-soft'],
  ['ink', 'cream'],
  ['ink', 'background'],
  ['muted-foreground', 'cream'],
  ['primary', 'cream'],
];

describe('design tokens', () => {
  it.each([':root', "[data-theme='dark']"])('meet WCAG AA (4.5:1) for text in %s', (selector) => {
    const tokens = block(selector);
    for (const [text, background] of PAIRS) {
      const ratio = contrast(tokens.get(text)!, tokens.get(background)!);
      expect(ratio, `${text} on ${background} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
