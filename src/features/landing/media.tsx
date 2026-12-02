import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { BLEED, PANEL_BLEED } from '@/components/layout/page-grid';
import { cn } from '@/lib/utils';

/** Pexels photos shipped in public/media (see public/media/CREDITS.md); intrinsic sizes avoid layout shift. */
export const IMAGES = {
  caobang: [1920, 2998],
  'dalat-street': [1920, 1280],
  dalat: [1920, 1080],
  danang: [1920, 2560],
  // Pages of a real Wolfari PDF export with sample data (rendered for this page).
  'export-cover': [1280, 1810],
  'export-fund': [1280, 1810],
  'export-timeline': [1280, 1810],
  friends: [1920, 2880],
  hagiang: [1920, 1278],
  'halong-drone': [1824, 2736],
  halong: [1920, 1080],
  'hanoi-night': [1920, 2560],
  hanoi: [1920, 2880],
  'hoian-street': [1920, 1280],
  hoian: [1920, 1280],
  hue: [1920, 1281],
  'ninhbinh-canoe': [1920, 2880],
  ninhbinh: [1920, 1440],
  phuquoc: [1920, 1080],
  saigon: [1920, 1281],
  terraces: [1920, 1080],
} as const satisfies Record<string, readonly [number, number]>;
export type ImageName = keyof typeof IMAGES;

export type VideoName =
  'hero' | 'cta' | 'step-discover' | 'step-plan' | 'step-crew' | 'step-go' | 'step-relive';

/** Lazy, responsive photo. Decorative by default (alt=""); pass alt when the image carries meaning. */
export function Photo({
  name,
  sizes = '(min-width: 1024px) 33vw, 80vw',
  alt = '',
  eager = false,
  className,
  ...props
}: Omit<ComponentProps<'img'>, 'src' | 'srcSet' | 'width' | 'height'> & {
  name: ImageName;
  eager?: boolean;
}) {
  const [width, height] = IMAGES[name];
  return (
    <img
      src={`/media/img/${name}-1280.webp`}
      srcSet={`/media/img/${name}-640.webp 640w, /media/img/${name}-1280.webp 1280w`}
      sizes={sizes}
      width={width}
      height={height}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      className={cn('object-cover', className)}
      {...props}
    />
  );
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

/**
 * Silent decorative loop. Loads only near the viewport, pauses off-screen, and shows just the
 * poster when the visitor prefers reduced motion.
 */
export function LoopVideo({
  name,
  eager = false,
  className,
}: {
  name: VideoName;
  eager?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [reduced] = useState(prefersReducedMotion);
  // Without IntersectionObserver there is no way to defer, so load right away.
  const [load, setLoad] = useState(() => eager || typeof IntersectionObserver === 'undefined');
  const poster = `/media/video/${name}-poster.webp`;

  useEffect(() => {
    const video = ref.current;
    if (!video || reduced || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setLoad(true);
          void video.play().catch(() => undefined);
        } else video.pause();
      },
      { rootMargin: '240px' },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [reduced]);

  if (reduced)
    return <img src={poster} alt="" aria-hidden="true" className={cn('object-cover', className)} />;
  return (
    <video
      ref={ref}
      className={cn('object-cover', className)}
      poster={poster}
      src={load ? `/media/video/${name}.mp4` : undefined}
      muted
      loop
      playsInline
      autoPlay={eager}
      preload={eager ? 'auto' : 'none'}
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}

/** Fades content up when it scrolls into view (instant without IntersectionObserver or with reduced motion). */
export function Reveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(
    () => prefersReducedMotion() || typeof IntersectionObserver === 'undefined',
  );
  useEffect(() => {
    const element = ref.current;
    if (!element || visible) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -10% 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [visible]);
  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={cn(
        'transition-[opacity,translate] duration-700 ease-out',
        visible ? 'translate-y-0 opacity-100' : 'translate-y-6 opacity-0',
        className,
      )}
    >
      {children}
    </div>
  );
}

export type Scroller = ReturnType<typeof useScroller>;

/** Jumps a track back to its first card (plain assignment also works where scrollTo is missing). */
function scrollToStart(track: HTMLElement) {
  track.scrollLeft = 0;
}

/**
 * State for a horizontal card row: a callback ref for the track, whether it is at either end, and
 * scroll(±1) / reset() helpers. Ends are re-measured on scroll, resize and when the cards change
 * (for example after filtering).
 */
export function useScroller() {
  const [track, setTrack] = useState<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const update = useCallback(() => {
    if (!track) return;
    const start = track.scrollLeft <= 4;
    const end = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
    setEdges((previous) =>
      previous.start === start && previous.end === end ? previous : { start, end },
    );
  }, [track]);
  useEffect(() => {
    if (!track || typeof ResizeObserver === 'undefined') return;
    const resize = new ResizeObserver(update);
    resize.observe(track);
    const mutation = new MutationObserver(update);
    mutation.observe(track, { childList: true });
    return () => {
      resize.disconnect();
      mutation.disconnect();
    };
  }, [track, update]);
  const scroll = (direction: 1 | -1) =>
    track?.scrollBy({ left: direction * track.clientWidth * 0.8, behavior: 'smooth' });
  const reset = () => {
    if (track) scrollToStart(track);
  };
  return { track, setTrack, edges, update, scroll, reset };
}

/** Previous/next buttons for a card row, placed in the section header (hidden on touch-size screens). */
export function ScrollButtons({
  scroller,
  previousLabel,
  nextLabel,
  className,
}: {
  scroller: Scroller;
  previousLabel: string;
  nextLabel: string;
  className?: string;
}) {
  return (
    <div className={cn('hidden shrink-0 gap-2 md:flex', className)}>
      {([-1, 1] as const).map((direction) => {
        const Icon = direction < 0 ? ArrowLeft : ArrowRight;
        return (
          <button
            key={direction}
            type="button"
            onClick={() => scroller.scroll(direction)}
            aria-label={direction < 0 ? previousLabel : nextLabel}
            disabled={direction < 0 ? scroller.edges.start : scroller.edges.end}
            className="inline-flex size-12 items-center justify-center rounded-full border border-ink/15 bg-surface text-ink shadow-card transition-colors hover:bg-ink hover:text-background disabled:pointer-events-none disabled:opacity-35"
          >
            <Icon className="size-5" aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}

/**
 * Full-width snap track. The first card starts on the content line of the page grid and the cards
 * scroll out to the edge; `inPanel` uses the padding for a track inside a rounded panel.
 */
export function ScrollTrack({
  scroller: { setTrack, update },
  children,
  inPanel = false,
  className,
}: {
  scroller: Scroller;
  children: ReactNode;
  inPanel?: boolean;
  className?: string;
}) {
  return (
    <div
      ref={setTrack}
      onScroll={update}
      className={cn(
        'flex snap-x snap-mandatory [scrollbar-width:none] gap-5 overflow-x-auto overscroll-x-contain scroll-smooth pt-4 pb-10 [&::-webkit-scrollbar]:hidden',
        inPanel ? PANEL_BLEED : BLEED,
        className,
      )}
    >
      {children}
    </div>
  );
}
