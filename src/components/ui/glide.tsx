import { useLayoutEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import styles from './glide.module.css';

const CHOSEN =
  '[aria-selected="true"], [aria-pressed="true"], [aria-checked="true"], [aria-current="page"]';

/**
 * The background behind the chosen button of a row or menu, sliding over when another is chosen.
 * Put it inside the element that holds the buttons, which needs the classes `relative isolate`; it
 * finds the chosen button by its ARIA state, so the buttons themselves carry no background.
 */
export function Glide({ className }: { className?: string }) {
  const pill = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const mark = pill.current;
    const row = mark?.parentElement;
    if (!mark || !row) return;
    let last: Element | null = null;
    const place = () => {
      const chosen = row.querySelector(CHOSEN);
      const frame = mark.offsetParent;
      if (!chosen || !frame) {
        last = null;
        mark.removeAttribute('data-on');
        mark.removeAttribute('data-moving');
        return;
      }
      const from = frame.getBoundingClientRect();
      const to = chosen.getBoundingClientRect();
      // It only slides from one button to the next; a resized row moves it along at once.
      mark.toggleAttribute('data-moving', last !== null && last !== chosen);
      last = chosen;
      mark.style.width = `${to.width}px`;
      mark.style.height = `${to.height}px`;
      mark.style.transform = `translate(${to.left - from.left - frame.clientLeft + frame.scrollLeft}px, ${to.top - from.top - frame.clientTop + frame.scrollTop}px)`;
      mark.setAttribute('data-on', '');
    };
    place();
    const changes = new MutationObserver(place);
    changes.observe(row, {
      subtree: true,
      childList: true,
      attributeFilter: ['aria-selected', 'aria-pressed', 'aria-checked', 'aria-current'],
    });
    if (typeof ResizeObserver === 'undefined') return () => changes.disconnect();
    const sizes = new ResizeObserver(place);
    sizes.observe(row);
    for (const child of row.children) if (child !== mark) sizes.observe(child);
    return () => {
      changes.disconnect();
      sizes.disconnect();
    };
  }, []);
  return <span ref={pill} aria-hidden="true" className={cn(styles.glide, className)} />;
}
