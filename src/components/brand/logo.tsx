import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/** The Wolfari mark: a compass ringed by four travel companions. */
export function WolfMark({ className }: { className?: string }) {
  return (
    <span
      className={cn('inline-flex size-9 shrink-0 items-center justify-center', className)}
      aria-hidden="true"
    >
      <img
        src="/brand/wolfari-mark.png"
        alt=""
        width="192"
        height="192"
        draggable={false}
        className="size-full object-contain"
      />
    </span>
  );
}

const PLANE =
  'M39 22.3c2 0 3.6.8 3.6 1.7s-1.6 1.7-3.6 1.7H29.2l-7.6 10.6h-3.9l3.6-10.6h-6.6l-3 3.8H8.4l1.8-5.5-1.8-5.5h3.3l3 3.8h6.6l-3.6-10.6h3.9l7.6 10.6z';
/** Companion dots under the wordmark (x from the logo's left edge). */
const DOTS = [
  { x: 61, color: '#3BA5E3' },
  { x: 87, color: '#2CCFD3' },
  { x: 114, color: '#F7B52C' },
  { x: 140, color: '#6CB33F' },
];
const STORY_MS = 1000;

/**
 * Hover and keyboard focus on the link around the logo: `hot` while the pointer or focus is on it,
 * `playing` for the one-shot story, which may start again only a second after the last one.
 */
function useLogoHover() {
  const ref = useRef<HTMLSpanElement>(null);
  const [hot, setHot] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const target = ref.current?.closest<HTMLElement>('a, button') ?? ref.current;
    if (!target) return;
    let busy = false;
    let timer = 0;
    const start = () => {
      setHot(true);
      if (busy) return;
      busy = true;
      setPlaying(true);
      timer = window.setTimeout(() => {
        busy = false;
        setPlaying(false);
      }, STORY_MS);
    };
    const stop = () => setHot(false);
    const focus = () => {
      if (target.matches(':focus-visible')) start();
    };
    target.addEventListener('pointerenter', start);
    target.addEventListener('pointerleave', stop);
    target.addEventListener('focus', focus);
    target.addEventListener('blur', stop);
    return () => {
      window.clearTimeout(timer);
      target.removeEventListener('pointerenter', start);
      target.removeEventListener('pointerleave', stop);
      target.removeEventListener('focus', focus);
      target.removeEventListener('blur', stop);
    };
  }, []);

  return { ref, hot, playing };
}

/**
 * Mark plus wordmark; the wordmark switches to its light version in dark mode, or always with
 * `onDark`, for a panel that is dark in both themes.
 */
export function Logo({
  className,
  folded = false,
  onDark = false,
}: {
  className?: string;
  /** Only the mark shows; the name fades in or out when this changes. */
  folded?: boolean;
  onDark?: boolean;
}) {
  const { ref, hot, playing } = useLogoHover();
  return (
    <span
      ref={ref}
      role="img"
      aria-label="Wolfari"
      className={cn(
        'logo-hover relative inline-flex shrink-0 items-center gap-2',
        hot && 'is-hot',
        playing && 'is-playing',
        folded && 'is-folded pointer-events-none',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="logo-halo pointer-events-none absolute -top-2.5 -left-2.5 size-15 rounded-full"
      />
      <WolfMark className="logo-mark relative size-10" />
      <span aria-hidden="true" className="logo-word relative inline-flex h-6 items-center">
        {!onDark && (
          <img
            src="/brand/wolfari-wordmark.png"
            alt=""
            draggable={false}
            className="h-full w-auto dark:hidden"
          />
        )}
        <img
          src="/brand/wolfari-wordmark-dark.png"
          alt=""
          draggable={false}
          className={cn('h-full w-auto', !onDark && 'hidden dark:block')}
        />
      </span>
      <svg
        aria-hidden="true"
        viewBox="0 0 160 70"
        className="pointer-events-none absolute -top-7.5 left-0 h-[70px] w-40 overflow-visible"
      >
        <path
          className="logo-trail"
          d="M36 36 C 66 24, 122 24, 156 34"
          pathLength={1}
          fill="none"
          stroke="#F7B52C"
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      </svg>
      <span aria-hidden="true" className="logo-plane pointer-events-none absolute top-0 left-0">
        <svg viewBox="0 0 48 48" className="size-3.5">
          <path d={PLANE} fill="#1BA6A8" />
        </svg>
      </span>
      {DOTS.map((dot, index) => (
        <span
          key={dot.color}
          aria-hidden="true"
          className="logo-dot pointer-events-none absolute top-9 size-[5px] rounded-full"
          style={{ left: dot.x - 2.5, background: dot.color, ['--i' as string]: index }}
        />
      ))}
    </span>
  );
}
