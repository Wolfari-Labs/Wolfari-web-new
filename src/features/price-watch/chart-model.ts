/**
 * Chart colours, light and dark (only the price chart uses them). Checked with the dataviz
 * validator (scripts/validate_palette.js) against the card surface:
 *   light "#00806a,#eb6a22" on #ffffff: band, chroma, CVD ΔE 9.9, normal ΔE 28.9, contrast all PASS;
 *   dark  "#2bb394,#e76624" on #151d20: band, chroma, CVD ΔE 12.7, normal ΔE 27.2, contrast all PASS.
 * Text never wears these: labels use the text tokens.
 */
export const CHART_COLOURS =
  '[--pw-series:#00806a] [--pw-threshold:#eb6a22] dark:[--pw-series:#2bb394] dark:[--pw-threshold:#e76624]';

export interface ChartPoint {
  id: string;
  /** Epoch milliseconds the price was observed. */
  at: number;
  price: number;
  priceLabel: string;
  timeLabel: string;
  below: boolean;
}

/** Round axis values (1, 2, 2.5 or 5 × 10ⁿ apart) covering [min, max]. */
export function niceTicks(min: number, max: number, count = 4) {
  const span = Math.max(max - min, 1);
  const raw = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / magnitude;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * magnitude;
  const ticks: number[] = [];
  for (let value = Math.floor(min / step) * step; value <= max + step * 0.999; value += step)
    ticks.push(Math.round(value));
  return ticks;
}
