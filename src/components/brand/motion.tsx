import type { ReactNode } from 'react';
import { useLocation, useNavigation } from 'react-router';
import { cn } from '@/lib/utils';

/** The four-colour compass ring of the logo (blue, cyan, sun, green), with a dot on each arc. */
const ARCS = [
  { color: '#3BA5E3', d: 'M21.1 13A33 33 0 0 1 58.9 13', x: 40, y: 7 },
  { color: '#2CCFD3', d: 'M67 21.1A33 33 0 0 1 67 58.9', x: 73, y: 40 },
  { color: '#F7B52C', d: 'M58.9 67A33 33 0 0 1 21.1 67', x: 40, y: 73 },
  { color: '#6CB33F', d: 'M13 58.9A33 33 0 0 1 13 21.1', x: 7, y: 40 },
];
const PLANE =
  'M39 22.3c2 0 3.6.8 3.6 1.7s-1.6 1.7-3.6 1.7H29.2l-7.6 10.6h-3.9l3.6-10.6h-6.6l-3 3.8H8.4l1.8-5.5-1.8-5.5h3.3l3 3.8h6.6l-3.6-10.6h3.9l7.6 10.6z';

export function CompassRing({ className, dots = true }: { className?: string; dots?: boolean }) {
  return (
    <svg viewBox="0 0 80 80" className={className} aria-hidden="true" focusable="false">
      {ARCS.map((arc) => (
        <path
          key={arc.color}
          d={arc.d}
          fill="none"
          stroke={arc.color}
          strokeWidth={dots ? 2.4 : 5}
          strokeLinecap="round"
        />
      ))}
      {dots &&
        ARCS.map((arc) => (
          <circle
            key={arc.color}
            cx={arc.x}
            cy={arc.y}
            r={3}
            fill={arc.color}
            className="stroke-background"
            strokeWidth={1.4}
          />
        ))}
    </svg>
  );
}

export type BadgeTone = 'primary' | 'success' | 'danger' | 'warning' | 'info';

/**
 * The dialog badge: the compass ring draws itself arc by arc, a dot pops on each arc (the four
 * travel companions), then the icon in the middle springs in.
 */
export function CompassBadge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn('compass-badge relative grid size-24 shrink-0 place-items-center', className)}
      aria-hidden="true"
    >
      <svg viewBox="0 0 80 80" className="absolute inset-0 size-full" focusable="false">
        {ARCS.map((arc, index) => (
          <path
            key={arc.color}
            d={arc.d}
            fill="none"
            stroke={arc.color}
            strokeWidth={5}
            strokeLinecap="round"
            pathLength={1}
            className="compass-badge-arc"
            style={{ animationDelay: `${index * 90}ms` }}
          />
        ))}
        {ARCS.map((arc, index) => (
          <circle
            key={arc.color}
            cx={arc.x}
            cy={arc.y}
            r={5}
            fill={arc.color}
            strokeWidth={2.5}
            className="compass-badge-dot stroke-surface"
            style={{ animationDelay: `${index * 90}ms` }}
          />
        ))}
      </svg>
      <span className="compass-badge-icon relative grid size-[63px] place-items-center rounded-full bg-surface shadow-[0_6px_18px_rgb(var(--shadow-color)/0.14)] [&_svg]:size-10">
        {children}
      </span>
    </span>
  );
}

/** Animated logo: the ring turns around a breathing compass. For page and section loading. */
export function BrandLoader({ size = 64, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn('relative inline-grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <CompassRing className="absolute inset-0 size-full animate-brand-spin [animation-duration:6s]" />
      <img
        src="/brand/wolfari-mark.png"
        alt=""
        draggable={false}
        className="w-[62%] animate-brand-breathe motion-reduce:animate-none"
      />
    </span>
  );
}

/** Small spinner from the ring arcs, for buttons and inline waits. Inherits size from font size. */
export function RingSpinner({ className }: { className?: string }) {
  return (
    <CompassRing
      dots={false}
      className={cn('size-[1.15em] shrink-0 animate-brand-spin', className)}
    />
  );
}

/** Compass whose needle searches back and forth, for "finding places" waits. */
export function CompassSearching({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn('size-10', className)} aria-hidden="true">
      <circle cx="24" cy="24" r="19" fill="#FFFFFF" stroke="#2CCFD3" strokeWidth="4" />
      <g className="brand-needle">
        <path d="M24 9l5 15h-10z" fill="#E8622A" />
        <path d="M24 39l-5-15h10z" fill="#0B6763" />
      </g>
      <circle cx="24" cy="24" r="2.6" fill="#FFFFFF" />
    </svg>
  );
}

/** Four bouncing dots in the logo colours, for short waits such as "sending…". */
export function BouncingDots({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-end gap-1', className)} aria-hidden="true">
      {ARCS.map((arc, index) => (
        <span
          key={arc.color}
          className="brand-dot size-2 rounded-full"
          style={{ background: arc.color, animationDelay: `${index * 120}ms` }}
        />
      ))}
    </span>
  );
}

/**
 * A plane pulling a sun-yellow trail along a dotted route. With `value` (0–100) it shows real
 * progress; without, it flies on a loop.
 */
export function PlaneProgress({ value, className }: { value?: number; className?: string }) {
  const known = typeof value === 'number';
  const percent = known ? Math.min(100, Math.max(0, value)) : 0;
  return (
    <span
      className={cn('relative block h-6 w-full', className)}
      role={known ? 'progressbar' : undefined}
      aria-valuenow={known ? Math.round(percent) : undefined}
      aria-valuemin={known ? 0 : undefined}
      aria-valuemax={known ? 100 : undefined}
    >
      <span className="absolute inset-x-0 top-2.5 h-1 rounded-full bg-[repeating-linear-gradient(90deg,color-mix(in_oklab,var(--color-primary)_22%,transparent)_0_8px,transparent_8px_14px)]" />
      <span
        className={cn('absolute top-0 h-6', !known && 'brand-plane')}
        style={known ? { left: `${percent}%` } : undefined}
      >
        <span className="absolute top-2.5 right-3 h-1 w-40 max-w-[50vw] rounded-full bg-gradient-to-r from-transparent to-sun" />
        <svg viewBox="0 0 48 48" className="relative -ml-3 size-6" aria-hidden="true">
          <path d={PLANE} fill="#1BA6A8" />
        </svg>
      </span>
    </span>
  );
}

/** Thin four-colour bar at the top of the page while a route (lazy page or loader) is loading. */
export function NavigationProgress() {
  const navigation = useNavigation();
  if (navigation.state === 'idle') return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px]" aria-hidden="true">
      <div className="nav-progress h-full bg-[linear-gradient(90deg,#3BA5E3,#2CCFD3,#F7B52C,#6CB33F)]" />
    </div>
  );
}

/**
 * Plays a short rise-and-fade when the page under it changes. `scope` says which part of the path
 * counts as "the page", so nested layouts are not replayed (or remounted) for their children.
 */
export function PageTransition({
  children,
  depth,
  className,
}: {
  children: ReactNode;
  /** How many path segments identify the page; omit for the whole path. */
  depth?: number;
  className?: string;
}) {
  const { pathname } = useLocation();
  const key =
    depth === undefined
      ? pathname
      : pathname
          .split('/')
          .slice(0, depth + 1)
          .join('/');
  return (
    <div key={key} className={cn('motion-safe:animate-page-in', className)}>
      {children}
    </div>
  );
}
