import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Check } from 'lucide-react';
import { BellRing } from '@/components/brand/icons';
import { cn } from '@/lib/utils';
import { PlaneMark } from './city-pair';
import { CHART_COLOURS, niceTicks, smoothPath, type ChartPoint } from '../chart-model';

/**
 * Room on the right for the price axis and its two tags (latest fare, alert price), and on top for
 * the hovered fare, so the readout never covers the line.
 */
const MARGIN = { top: 34, right: 74, bottom: 28, left: 2 };
/** Height of a tag on the price axis, so two never overlap. */
const TAG = 22;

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

/** The two axis tags, nudged apart when the latest fare sits close to the alert price. */
function placeTags(latest: number, alert: number, top: number, bottom: number) {
  if (Math.abs(latest - alert) >= TAG) return { latest, alert };
  const middle = Math.min(Math.max((latest + alert) / 2, top + TAG / 2), bottom - TAG / 2);
  const latestAbove = latest <= alert;
  return {
    latest: middle + (latestAbove ? -TAG / 2 : TAG / 2),
    alert: middle + (latestAbove ? TAG / 2 : -TAG / 2),
  };
}

/**
 * One series of observed fares over time, drawn as a smooth line over a soft wash, with the alert
 * price as a dashed reference line. The price axis sits on the right and tags the latest fare and
 * the alert price. A crosshair snaps to the nearest observation on hover; the arrow keys step
 * through them when the chart has focus, and assistive tech reads each one out. The table view
 * carries the same data.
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
  const gradientId = useId();
  const firstPoint = points[0];
  const end = points.at(-1);
  if (!firstPoint || !end) return null;

  const height = width < 480 ? 226 : 264;
  const plot = {
    left: MARGIN.left,
    right: width - MARGIN.right,
    top: MARGIN.top,
    bottom: height - MARGIN.bottom,
  };
  const prices = points.map((point) => point.price);
  const low = Math.min(...prices, threshold);
  const high = Math.max(...prices, threshold);
  const pad = (high - low) * 0.12 || high * 0.05 || 1;
  const ticks = niceTicks(Math.max(0, low - pad), high + pad);
  const [yMin, yMax] = [ticks[0] ?? 0, ticks.at(-1) ?? 1];
  const first = firstPoint.at;
  const last = end.at;
  const [t0, t1] = first === last ? [first - 12 * 3_600_000, last + 12 * 3_600_000] : [first, last];
  const x = (at: number) => plot.left + ((at - t0) / (t1 - t0)) * (plot.right - plot.left);
  const y = (price: number) =>
    plot.bottom - ((price - yMin) / (yMax - yMin || 1)) * (plot.bottom - plot.top);

  const coords = points.map((point) => [x(point.at), y(point.price)] as const);
  const line = smoothPath(coords);
  const area = `${line} L${x(last).toFixed(1)},${plot.bottom} L${x(first).toFixed(1)},${plot.bottom} Z`;
  const crest = Math.min(...coords.map(([, value]) => value));
  const xTickCount = Math.max(2, Math.min(6, Math.floor((plot.right - plot.left) / 84)));
  const xTicks = Array.from(
    { length: xTickCount },
    (_, index) => t0 + ((t1 - t0) * index) / (xTickCount - 1),
  );
  const thresholdY = y(threshold);
  const endIndex = points.length - 1;
  const endX = x(end.at);
  const endY = y(end.price);
  const tags = placeTags(endY, thresholdY, plot.top, plot.bottom);
  const lowest = points.reduce((best, point) => (point.price < best.price ? point : best));
  // The lowest fare gets a ring, unless it is (next to) the latest one, which has the plane.
  const markLowest = Math.abs(x(lowest.at) - x(end.at)) > 36;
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

  const focusX = focus ? x(focus.at) : 0;
  const focusY = focus ? y(focus.price) : 0;
  const reading = points[active ?? endIndex] ?? end;
  const tag =
    'pointer-events-none absolute flex h-5 -translate-y-1/2 items-center gap-1 rounded-md px-1.5 text-[11px] font-bold whitespace-nowrap tabular-nums';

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
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          className="block max-w-full touch-pan-y overflow-visible select-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id={gradientId}
              gradientUnits="userSpaceOnUse"
              x1={0}
              x2={0}
              y1={crest}
              y2={plot.bottom}
            >
              <stop offset="0" style={{ stopColor: 'var(--pw-series)', stopOpacity: 0.2 }} />
              <stop offset="1" style={{ stopColor: 'var(--pw-series)', stopOpacity: 0 }} />
            </linearGradient>
          </defs>
          {ticks.map((value) => {
            const at = y(value);
            const crowded =
              Math.abs(at - tags.latest) < TAG * 0.7 || Math.abs(at - tags.alert) < TAG * 0.7;
            return (
              <g key={value}>
                <line
                  x1={plot.left}
                  x2={plot.right}
                  y1={at}
                  y2={at}
                  className="stroke-border"
                  strokeOpacity={value === yMin ? 1 : 0.6}
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
                {!crowded && (
                  <text
                    x={plot.right + 10}
                    y={at}
                    dy="0.32em"
                    className="fill-muted-foreground text-[11px] tabular-nums"
                  >
                    {axis(value)}
                  </text>
                )}
              </g>
            );
          })}
          {xTicks.map((at, index) => (
            <text
              key={at}
              x={x(at)}
              y={height - 8}
              textAnchor={index === 0 ? 'start' : index === xTicks.length - 1 ? 'end' : 'middle'}
              className="fill-muted-foreground text-[11px] tabular-nums"
            >
              {tick(at, t1 - t0)}
            </text>
          ))}
          <path d={area} fill={`url(#${gradientId})`} />
          <line
            x1={plot.left}
            x2={plot.right}
            y1={thresholdY}
            y2={thresholdY}
            className="stroke-(--pw-threshold)"
            strokeWidth={1.5}
            strokeDasharray="5 5"
            strokeLinecap="round"
          />
          <path
            d={line}
            fill="none"
            className="stroke-(--pw-series)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {markLowest && (
            <circle
              cx={x(lowest.at)}
              cy={y(lowest.price)}
              r={4}
              className="fill-surface stroke-(--pw-series)"
              strokeWidth={2}
            />
          )}
          {focus && (
            <line
              x1={focusX}
              x2={focusX}
              y1={plot.top - 8}
              y2={plot.bottom}
              className="stroke-muted-foreground"
              strokeOpacity={0.6}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          )}
          <PlaneMark
            x={endX - 26}
            y={endY - 15}
            width={30}
            height={30}
            className="fill-(--pw-series) stroke-surface"
            strokeWidth={4}
            style={{ paintOrder: 'stroke' }}
          />
          {focus && (
            <>
              <circle
                cx={focusX}
                cy={focusY}
                r={10}
                className="fill-(--pw-series)"
                fillOpacity={0.16}
              />
              <circle
                cx={focusX}
                cy={focusY}
                r={5}
                className="fill-(--pw-series) stroke-surface"
                strokeWidth={2}
              />
            </>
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

        <span
          aria-hidden="true"
          title={thresholdLabel}
          className={cn(tag, 'border border-(--pw-threshold) bg-surface text-foreground')}
          style={{ left: plot.right + 6, top: tags.alert }}
        >
          <BellRing className="size-3 text-(--pw-threshold)" />
          {axis(threshold)}
        </span>
        <span
          aria-hidden="true"
          className={cn(tag, 'bg-(--pw-series) text-white dark:text-[#0b1214]')}
          style={{ left: plot.right + 6, top: tags.latest }}
        >
          {axis(end.price)}
        </span>

        {focus && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 z-10 flex h-7 -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-surface px-3 text-xs whitespace-nowrap shadow-pop"
            style={{ left: Math.min(Math.max(focusX, 110), plot.right - 110) }}
          >
            <span className="font-extrabold text-foreground tabular-nums">{focus.priceLabel}</span>
            <span className="text-muted-foreground tabular-nums">{focus.timeLabel}</span>
            {focus.below && (
              <span className="inline-flex items-center gap-0.5 font-semibold text-foreground">
                <Check className="size-3.5 text-success" />
                {compare(true)}
              </span>
            )}
          </div>
        )}
      </div>
    </>
  );
}
