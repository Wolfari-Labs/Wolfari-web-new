import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '@/lib/utils';
import { CHART_COLOURS, niceTicks, type ChartPoint } from '../chart-model';

const HEIGHT = 240;
const MARGIN = { top: 16, right: 18, bottom: 30, left: 56 };

function useWidth(fallback: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(280, Math.round(entry.contentRect.width)));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * One series of observed fares over time with the alert price as a dashed reference line. A
 * crosshair snaps to the nearest observation on hover; the arrow keys step through them when the
 * chart has focus, and a live region reads each one out. The table view carries the same data.
 */
export function PriceChart({
  points,
  threshold,
  thresholdLabel,
  label,
  hint,
  dimmed,
  tick,
  axis,
  compare,
}: {
  /** Oldest first. */
  points: ChartPoint[];
  threshold: number;
  thresholdLabel: string;
  label: string;
  hint: string;
  dimmed?: boolean;
  tick: (at: number, span: number) => string;
  axis: (value: number) => string;
  compare: (below: boolean) => string;
}) {
  const [box, width] = useWidth(640);
  const [active, setActive] = useState<number | null>(null);
  const hintId = useId();
  const firstPoint = points[0];
  const end = points.at(-1);
  if (!firstPoint || !end) return null;

  const plot = {
    left: MARGIN.left,
    right: width - MARGIN.right,
    top: MARGIN.top,
    bottom: HEIGHT - MARGIN.bottom,
  };
  const prices = points.map((point) => point.price);
  const low = Math.min(...prices, threshold);
  const high = Math.max(...prices, threshold);
  const pad = (high - low) * 0.08 || high * 0.05 || 1;
  const ticks = niceTicks(Math.max(0, low - pad), high + pad);
  const [yMin, yMax] = [ticks[0] ?? 0, ticks.at(-1) ?? 1];
  const first = firstPoint.at;
  const last = end.at;
  const [t0, t1] = first === last ? [first - 12 * 3_600_000, last + 12 * 3_600_000] : [first, last];
  const x = (at: number) => plot.left + ((at - t0) / (t1 - t0)) * (plot.right - plot.left);
  const y = (price: number) =>
    plot.bottom - ((price - yMin) / (yMax - yMin || 1)) * (plot.bottom - plot.top);

  const line = points
    .map(
      (point, index) =>
        `${index ? 'L' : 'M'}${x(point.at).toFixed(1)},${y(point.price).toFixed(1)}`,
    )
    .join(' ');
  const area = `${line} L${x(last).toFixed(1)},${plot.bottom} L${x(first).toFixed(1)},${plot.bottom} Z`;
  const xTickCount = Math.max(2, Math.min(6, Math.floor((plot.right - plot.left) / 110)));
  const xTicks = Array.from(
    { length: xTickCount },
    (_, index) => t0 + ((t1 - t0) * index) / (xTickCount - 1),
  );
  const thresholdY = y(threshold);
  const endIndex = points.length - 1;
  const endX = x(end.at);
  const endY = y(end.price);
  const focus = active === null ? null : points[active];

  function nearest(event: PointerEvent<SVGRectElement>) {
    const bounds = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
    if (!bounds) return;
    const pointer = ((event.clientX - bounds.left) / bounds.width) * width;
    let best = 0;
    let distance = Infinity;
    points.forEach((point, index) => {
      const gap = Math.abs(x(point.at) - pointer);
      if (gap < distance) [best, distance] = [index, gap];
    });
    setActive(best);
  }

  function step(event: KeyboardEvent<HTMLDivElement>) {
    const current = active ?? endIndex;
    const next =
      event.key === 'ArrowLeft' || event.key === 'ArrowDown'
        ? Math.max(0, current - 1)
        : event.key === 'ArrowRight' || event.key === 'ArrowUp'
          ? Math.min(endIndex, current + 1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? endIndex
              : undefined;
    if (event.key === 'Escape') setActive(null);
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
  }

  const tooltipLeft = focus ? Math.min(Math.max(x(focus.at), 84), width - 84) : 0;
  const reading = points[active ?? endIndex] ?? end;

  // A scrubber over the observations: focus it and the arrow keys move the crosshair, and screen
  // readers announce each observation through aria-valuetext. The table view has the same data.
  return (
    <>
      <p id={hintId} className="sr-only">
        {hint}
      </p>
      <div
        ref={box}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-describedby={hintId}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={endIndex}
        aria-valuenow={active ?? endIndex}
        aria-valuetext={`${reading.timeLabel}: ${reading.priceLabel}, ${compare(reading.below)}`}
        onKeyDown={step}
        onFocus={() => setActive((current) => current ?? endIndex)}
        onBlur={() => setActive(null)}
        className={cn(
          CHART_COLOURS,
          'relative rounded-xl transition-opacity outline-none focus-visible:ring-3 focus-visible:ring-ring/40',
          dimmed && 'opacity-60',
        )}
      >
        <svg
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          className="block max-w-full touch-pan-y select-none"
          aria-hidden="true"
        >
          {ticks.map((value) => (
            <g key={value}>
              <line
                x1={plot.left}
                x2={plot.right}
                y1={y(value)}
                y2={y(value)}
                className="stroke-border"
                strokeWidth={1}
                shapeRendering="crispEdges"
              />
              <text
                x={plot.left - 8}
                y={y(value)}
                dy="0.32em"
                textAnchor="end"
                className="fill-muted-foreground text-[11px] tabular-nums"
              >
                {axis(value)}
              </text>
            </g>
          ))}
          {xTicks.map((at, index) => (
            <text
              key={at}
              x={x(at)}
              y={HEIGHT - 8}
              textAnchor={index === 0 ? 'start' : index === xTicks.length - 1 ? 'end' : 'middle'}
              className="fill-muted-foreground text-[11px] tabular-nums"
            >
              {tick(at, t1 - t0)}
            </text>
          ))}
          <path d={area} className="fill-(--pw-series)" fillOpacity={0.08} />
          <line
            x1={plot.left}
            x2={plot.right}
            y1={thresholdY}
            y2={thresholdY}
            className="stroke-(--pw-threshold)"
            strokeWidth={1.5}
            strokeDasharray="6 4"
          />
          <text
            x={plot.left + 6}
            y={thresholdY - 7 < plot.top + 8 ? thresholdY + 15 : thresholdY - 7}
            className="fill-foreground stroke-surface text-[11px] font-semibold"
            strokeWidth={4}
            strokeLinejoin="round"
            style={{ paintOrder: 'stroke' }}
          >
            {thresholdLabel}
          </text>
          <path
            d={line}
            fill="none"
            className="stroke-(--pw-series)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {focus && (
            <line
              x1={x(focus.at)}
              x2={x(focus.at)}
              y1={plot.top}
              y2={plot.bottom}
              className="stroke-muted-foreground"
              strokeOpacity={0.5}
              strokeWidth={1}
            />
          )}
          <circle
            cx={endX}
            cy={endY}
            r={4}
            className="fill-(--pw-series) stroke-surface"
            strokeWidth={2}
          />
          {!focus && (
            <text
              x={endX - 8}
              y={endY - 10 < plot.top + 4 ? endY + 18 : endY - 10}
              textAnchor="end"
              className="fill-foreground stroke-surface text-xs font-bold tabular-nums"
              strokeWidth={4}
              strokeLinejoin="round"
              style={{ paintOrder: 'stroke' }}
            >
              {end.priceLabel}
            </text>
          )}
          {focus && (
            <circle
              cx={x(focus.at)}
              cy={y(focus.price)}
              r={5}
              className="fill-(--pw-series) stroke-surface"
              strokeWidth={2}
            />
          )}
          <rect
            x={plot.left}
            y={plot.top}
            width={Math.max(0, plot.right - plot.left)}
            height={plot.bottom - plot.top}
            fill="transparent"
            onPointerMove={nearest}
            onPointerDown={nearest}
            onPointerLeave={() => setActive(null)}
          />
        </svg>
        {focus && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1 z-10 -translate-x-1/2 rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-pop"
            style={{ left: tooltipLeft }}
          >
            <p className="text-sm font-extrabold text-foreground tabular-nums">
              {focus.priceLabel}
            </p>
            <p className="text-muted-foreground">{focus.timeLabel}</p>
            <p className="mt-0.5 font-semibold text-foreground">{compare(focus.below)}</p>
          </div>
        )}
      </div>
    </>
  );
}
