import { useLayoutEffect, useRef, type RefObject } from 'react';
import { useFundMotion } from './fund-motion';

/**
 * Rows marked `data-row` slide from where they were to where they are when the list changes, and a
 * new row drops in. `order` names the rows in order; nothing moves while it stays the same.
 */
export function useMovingRows(list: RefObject<HTMLElement | null>, order: string) {
  const motion = useFundMotion();
  const last = useRef<{ order: string; tops: Map<string, number> } | null>(null);
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const from = element.getBoundingClientRect().top;
    const rows = [...element.querySelectorAll<HTMLElement>('[data-row]')];
    const tops = new Map(
      rows.map((row) => [row.dataset.row ?? '', row.getBoundingClientRect().top - from]),
    );
    const before = last.current;
    last.current = { order, tops };
    if (!before || before.order === order) return;
    for (const row of rows) {
      const was = before.tops.get(row.dataset.row ?? '');
      const is = tops.get(row.dataset.row ?? '') ?? 0;
      if (was === undefined)
        motion.go(
          row,
          [
            { opacity: 0, transform: 'translateY(-22px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 420 },
        );
      else if (Math.abs(was - is) > 1)
        motion.go(row, [{ transform: `translateY(${was - is}px)` }, { transform: 'none' }], {
          duration: 460,
        });
    }
  });
}
