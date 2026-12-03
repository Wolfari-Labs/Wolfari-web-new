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

type XY = readonly [number, number];

/** The tangent at an inner point (Steffen's method, as d3's curveMonotoneX): never overshoots. */
function innerSlope(h0: number, h1: number, s0: number, s1: number) {
  const p = (s0 * h1 + s1 * h0) / (h0 + h1);
  return (
    (Math.sign(s0) + Math.sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0
  );
}

/**
 * An SVG path through the points (sorted by x) as a smooth monotone curve: it bends between
 * observations but never rises above or dips below them, so no fare is drawn that was not seen.
 */
export function smoothPath(points: readonly XY[]) {
  const f = (value: number) => value.toFixed(1);
  const [start] = points;
  if (!start) return '';
  if (points.length < 3)
    return points.map(([x, y], index) => `${index ? 'L' : 'M'}${f(x)},${f(y)}`).join(' ');
  const gaps = points.slice(1).map(([x], index) => x - (points[index]?.[0] ?? x));
  const slopes = points
    .slice(1)
    .map(([, y], index) =>
      gaps[index] ? (y - (points[index]?.[1] ?? y)) / (gaps[index] ?? 1) : 0,
    );
  const inner = slopes
    .slice(1)
    .map((slope, index) =>
      innerSlope(gaps[index] ?? 0, gaps[index + 1] ?? 0, slopes[index] ?? 0, slope),
    );
  // The ends lean on their neighbour, as d3 does, so the curve does not kink there.
  const end = (gap: number, slope: number, next: number) => (gap ? (3 * slope - next) / 2 : next);
  const tangents = [
    end(gaps[0] ?? 0, slopes[0] ?? 0, inner[0] ?? 0),
    ...inner,
    end(gaps.at(-1) ?? 0, slopes.at(-1) ?? 0, inner.at(-1) ?? 0),
  ];
  let path = `M${f(start[0])},${f(start[1])}`;
  for (let index = 1; index < points.length; index += 1) {
    const [x0, y0] = points[index - 1] ?? start;
    const [x1, y1] = points[index] ?? start;
    const third = (x1 - x0) / 3;
    path += ` C${f(x0 + third)},${f(y0 + (tangents[index - 1] ?? 0) * third)} ${f(x1 - third)},${f(
      y1 - (tangents[index] ?? 0) * third,
    )} ${f(x1)},${f(y1)}`;
  }
  return path;
}

export interface PriceSummary {
  low: ChartPoint;
  high: ChartPoint;
  first: ChartPoint;
  last: ChartPoint;
  /** Latest against the first observation, e.g. -0.12 for 12% cheaper. */
  change: number;
}

/** Lowest, highest and the change since the first observation (points oldest first). */
export function summarize(points: readonly ChartPoint[]): PriceSummary | null {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  let low = first;
  let high = first;
  for (const point of points) {
    if (point.price < low.price) low = point;
    if (point.price > high.price) high = point;
  }
  return { low, high, first, last, change: first.price ? last.price / first.price - 1 : 0 };
}
