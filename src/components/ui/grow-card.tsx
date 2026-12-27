import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { cn } from '@/lib/utils';
import styles from './grow.module.css';

const LONG_MS = 370;
const START_MS = 30;

/**
 * The inside of a popup that grows out of the round button that opened it (`grow.module.css`).
 * The popup itself takes the class `frame` and its corner size as `--corner`, the button `face`,
 * and every part that should appear in turn is marked with `data-row`.
 */
export function GrowCard({
  button,
  className,
  children,
}: {
  button: RefObject<HTMLElement | null>;
  className?: string;
  children: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The popup is put in its place right after mounting and still before the next frame.
    const next = requestAnimationFrame(() => {
      const frame = card.current?.parentElement;
      if (!frame || !button.current) return;
      const box = frame.getBoundingClientRect();
      const from = button.current.getBoundingClientRect();
      if (!box.height || !from.height) return;
      const middle = { x: from.left + from.width / 2, y: from.top + from.height / 2 };
      frame.style.setProperty('--button-top', `${middle.y - 16 - box.top}px`);
      frame.style.setProperty('--button-right', `${box.right - middle.x - 16}px`);
      // A row waits until the lower edge of the card gets to it.
      for (const row of frame.querySelectorAll<HTMLElement>('[data-row]')) {
        const top = Math.min(
          1,
          Math.max(0, (row.getBoundingClientRect().top - box.top) / box.height),
        );
        const wait = START_MS + LONG_MS * (1 - (1 - top) ** 0.25);
        row.style.setProperty('--wait', `${Math.round(wait)}ms`);
      }
    });
    return () => cancelAnimationFrame(next);
  }, [button]);
  return (
    <>
      <div aria-hidden="true" className={styles.skin} />
      <div ref={card} className={cn(styles.card, className)}>
        {children}
      </div>
    </>
  );
}

/** The ring drawn around the button while its popup is open. */
export function GrowRing() {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40" className={styles.ring}>
      <circle cx="20" cy="20" r="18.5" pathLength="100" />
    </svg>
  );
}
