import { useEffect, useRef, useState, type FocusEvent } from 'react';
import { useScroller, type Scroller } from './media';

const AUTOPLAY_QUERY =
  '(min-width: 768px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';
const PIXELS_PER_SECOND = 20;
/** How long the page must be still before the strip moves again. */
const SCROLL_SETTLE_MS = 180;

/** A looping destination strip with independent user and interaction pauses. */
export function useDestinationMarquee() {
  const scroller = useScroller();
  const { track } = scroller;
  const period = useRef(0);
  const [canAnimate, setCanAnimate] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const group = track?.firstElementChild;
    if (!track || !group || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(AUTOPLAY_QUERY);
    const measure = () => {
      const width = group.getBoundingClientRect().width;
      const gap = Number.parseFloat(getComputedStyle(track).columnGap) || 0;
      period.current = width + gap;
      setCanAnimate(media.matches && width > track.clientWidth + 1);
    };
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    resize?.observe(track);
    resize?.observe(group);
    media.addEventListener('change', measure);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      resize?.disconnect();
      media.removeEventListener('change', measure);
      window.removeEventListener('resize', measure);
    };
  }, [track]);

  useEffect(() => {
    if (!track || !canAnimate || paused || hovered || focused) return;
    let frame = 0;
    let previousTime: number | null = null;
    let position = track.scrollLeft;
    let lastWritten = position;
    let inView = true;
    let pageScrolling = false;
    let settle = 0;

    const advance = (time: number) => {
      // Preserve fractional movement even when the browser rounds scrollLeft to whole pixels.
      if (track.scrollLeft !== lastWritten) position = track.scrollLeft;
      const elapsed = previousTime === null ? 0 : Math.min(time - previousTime, 64);
      previousTime = time;
      if (period.current > 0) {
        position = (position + (elapsed * PIXELS_PER_SECOND) / 1000) % period.current;
        track.scrollLeft = position;
        lastWritten = track.scrollLeft;
      }
      frame = requestAnimationFrame(advance);
    };
    const syncVisibility = () => {
      cancelAnimationFrame(frame);
      previousTime = null;
      if (inView && !pageScrolling && document.visibilityState !== 'hidden')
        frame = requestAnimationFrame(advance);
    };
    // Moving the cards while the page scrolls makes both stutter on integrated graphics.
    const holdWhileScrolling = () => {
      window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        pageScrolling = false;
        syncVisibility();
      }, SCROLL_SETTLE_MS);
      if (pageScrolling) return;
      pageScrolling = true;
      syncVisibility();
    };
    const observer =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(([entry]) => {
            inView = entry?.isIntersecting ?? false;
            syncVisibility();
          });
    observer?.observe(track);
    document.addEventListener('visibilitychange', syncVisibility);
    window.addEventListener('scroll', holdWhileScrolling, { passive: true });
    syncVisibility();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener('visibilitychange', syncVisibility);
      window.removeEventListener('scroll', holdWhileScrolling);
      window.clearTimeout(settle);
    };
  }, [track, canAnimate, paused, hovered, focused]);

  function scroll(direction: 1 | -1) {
    setPaused(true);
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced && track) {
      track.scrollBy({ left: direction * track.clientWidth * 0.8, behavior: 'instant' });
      return;
    }
    if (!canAnimate || !track || period.current <= 0) {
      scroller.scroll(direction);
      return;
    }
    const groupWidth = track.firstElementChild?.getBoundingClientRect().width ?? 0;
    // Two copies leave this much room for a smooth move across the joining edge.
    const distance = Math.min(track.clientWidth * 0.8, groupWidth - track.clientWidth);
    let position = track.scrollLeft % period.current;
    if (direction < 0 && position < distance) position += period.current;
    track.scrollTo({ left: position, behavior: 'instant' });
    track.scrollTo({ left: position + direction * distance, behavior: 'smooth' });
  }

  return {
    scroller: {
      ...scroller,
      scroll,
      edges: canAnimate ? { start: false, end: false } : scroller.edges,
    } satisfies Scroller,
    canAnimate,
    paused,
    togglePaused: () => setPaused((value) => !value),
    interactionProps: {
      onMouseEnter: () => setHovered(true),
      onMouseLeave: () => setHovered(false),
      onFocusCapture: () => setFocused(true),
      onBlurCapture: (event: FocusEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      },
    },
  };
}
