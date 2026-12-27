import { useLayoutEffect, useRef } from 'react';

const EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/**
 * When `step` changes, everything marked `data-glide` slides from where it was to its new place and
 * whatever just appeared fades in. Transform and opacity only, so nothing is laid out again while
 * it moves. The container must be positioned (`relative`).
 */
export function useGlide<T extends HTMLElement>(step: string) {
  const container = useRef<T>(null);
  const tops = useRef(new Map<HTMLElement, number>());
  const shown = useRef(step);

  // Every render: a validation message also moves things, and the next switch starts from there.
  useLayoutEffect(() => {
    const items = container.current?.querySelectorAll<HTMLElement>('[data-glide]') ?? [];
    const before = tops.current;
    const after = new Map<HTMLElement, number>();
    for (const item of items) after.set(item, item.offsetTop);
    tops.current = after;
    if (shown.current === step) return;
    shown.current = step;
    if (
      typeof window.matchMedia !== 'function' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    for (const [item, top] of after) {
      if (typeof item.animate !== 'function') return;
      const previous = before.get(item);
      if (previous === undefined) {
        item.animate(
          [
            { opacity: 0, transform: 'translateY(-6px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 260, delay: 60, easing: EASING, fill: 'backwards' },
        );
        continue;
      }
      // Switching back mid-move continues from where the element is on screen.
      const running = item.getAnimations();
      const offset = running.length
        ? new DOMMatrixReadOnly(getComputedStyle(item).transform).m42
        : 0;
      for (const animation of running) animation.cancel();
      const distance = previous + offset - top;
      if (Math.abs(distance) < 0.5) continue;
      item.animate([{ transform: `translateY(${distance}px)` }, { transform: 'none' }], {
        duration: 340,
        easing: EASING,
      });
    }
  });

  return container;
}
