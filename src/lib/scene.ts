import { flushSync } from 'react-dom';

const TURN_MS = 420;
const NEXT_LEAF_MS = 26;
const SWEEP_MS = 520;
let latest = 0;

/**
 * Changes the page while the browser keeps a picture of how it was, and `play` animates from one
 * to the other. Where that is not possible, or motion is unwelcome, the change just happens.
 * `data-scene` on <html> holds back the browser's own cross-fade (see index.css).
 */
function scene(name: string, change: () => void, play: () => Animation[]) {
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (still || !('startViewTransition' in document)) {
    change();
    return;
  }
  const root = document.documentElement;
  const turn = (latest += 1);
  root.dataset.scene = name;
  const transition = document.startViewTransition(() => flushSync(change));
  let playing: Animation[] = [];
  // It is skipped when the tab is hidden or another one starts; the change is made all the same.
  transition.ready.then(() => (playing = play())).catch(() => undefined);
  void transition.finished.finally(() => {
    for (const animation of playing) animation.cancel();
    if (turn === latest) delete root.dataset.scene;
  });
}

const animate = (part: string, frames: Keyframe[], options: KeyframeAnimationOptions) =>
  document.documentElement.animate(frames, {
    fill: 'both',
    pseudoElement: `::view-transition-${part}`,
    ...options,
  });

/** Lets a new look (light or dark) spread over the page from the middle of `from`. */
export function sweep(from: Element | null | undefined, change: () => void) {
  const box = from?.getBoundingClientRect();
  const x = box ? box.left + box.width / 2 : window.innerWidth / 2;
  const y = box ? box.top + box.height / 2 : 0;
  const far = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  scene('sweep', change, () => [
    animate(
      'new(root)',
      [
        { clipPath: `circle(0px at ${x}px ${y}px)` },
        { clipPath: `circle(${far}px at ${x}px ${y}px)` },
      ],
      { duration: SWEEP_MS, easing: 'cubic-bezier(0.45, 0, 0.35, 1)' },
    ),
  ]);
}

/**
 * Turns the leaves of a wall calendar, one a moment after the other: forward lifts the old leaves
 * off, back lets the earlier ones fall over them. Every leaf is an element with `data-leaf` and
 * its name in `--leaf`: `leaf-0`, `leaf-1`…
 */
export function turnLeaves(way: 'next' | 'back', leaves: number, change: () => void) {
  scene(`leaf-${way}`, change, () => {
    const flat = { transform: 'perspective(1900px) rotateX(0deg)', transformOrigin: '50% 0' };
    const lifted = { transform: 'perspective(1900px) rotateX(92deg)', transformOrigin: '50% 0' };
    return Array.from({ length: leaves }, (_, leaf) =>
      animate(
        way === 'next' ? `old(leaf-${leaf})` : `new(leaf-${leaf})`,
        way === 'next' ? [flat, lifted] : [lifted, flat],
        {
          delay: leaf * NEXT_LEAF_MS,
          duration: TURN_MS,
          easing:
            way === 'next' ? 'cubic-bezier(0.5, 0, 0.75, 0.4)' : 'cubic-bezier(0.25, 0.6, 0.4, 1)',
        },
      ),
    );
  });
}
