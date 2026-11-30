import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Pexels photos shipped in public/media (see public/media/CREDITS.md); intrinsic sizes avoid layout shift. */
export const IMAGES = {
  caobang: [1920, 2998],
  'dalat-street': [1920, 1280],
  dalat: [1920, 1080],
  danang: [1920, 2560],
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

/** Horizontal snap scroller with previous/next buttons for pointer users. */
export function ScrollRow({
  children,
  previousLabel,
  nextLabel,
  className,
}: {
  children: ReactNode;
  previousLabel: string;
  nextLabel: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (direction: 1 | -1) =>
    ref.current?.scrollBy({ left: direction * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <div className="relative">
      <div
        ref={ref}
        className={cn(
          'flex snap-x snap-mandatory [scrollbar-width:none] gap-5 overflow-x-auto scroll-smooth px-4 pt-4 pb-10 sm:px-6 lg:px-[max(1.5rem,calc((100vw-72rem)/2))] [&::-webkit-scrollbar]:hidden',
          className,
        )}
      >
        {children}
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-1/2 hidden -translate-y-1/2 justify-between px-3 md:flex">
        {([-1, 1] as const).map((direction) => (
          <button
            key={direction}
            type="button"
            onClick={() => scroll(direction)}
            aria-label={direction < 0 ? previousLabel : nextLabel}
            className="pointer-events-auto inline-flex size-12 items-center justify-center rounded-full bg-surface/95 text-xl font-bold text-ink shadow-pop transition-transform hover:scale-105"
          >
            <span aria-hidden="true">{direction < 0 ? '‹' : '›'}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
