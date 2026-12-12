import type { CSSProperties } from 'react';

const COLORS = ['#3BA5E3', '#2CCFD3', '#F7B52C', '#6CB33F', '#F28A21', '#E8622A'];
const SHAPES = ['w-2 h-3 rounded-[2px]', 'size-2 rounded-full', 'w-[5px] h-3.5 rounded-[3px]'];
const PIECES = 34;

export interface Burst {
  id: number;
  pieces: { style: CSSProperties; className: string }[];
}

let bursts: Burst[] = [];

export const getBursts = () => bursts;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const random = (min: number, max: number) => min + Math.random() * (max - min);

/**
 * Fires one burst of confetti in the logo colours. Only for milestones of the whole group (joining
 * a trip, a confirmed contribution, the fund closed), never for everyday saves. Skipped when the
 * user prefers reduced motion.
 */
export function celebrate() {
  if (typeof window === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const id = nextId++;
  const pieces = Array.from({ length: PIECES }, (_, index) => ({
    className: SHAPES[index % SHAPES.length] ?? '',
    style: {
      '--x': `${random(-45, 45).toFixed(1)}vw`,
      '--dx': `${random(-8, 8).toFixed(1)}vw`,
      '--up': `-${random(18, 38).toFixed(1)}vh`,
      '--r': `${Math.round(random(200, 720)) * (index % 2 ? 1 : -1)}deg`,
      background: COLORS[index % COLORS.length],
      animationDelay: `${Math.round(random(0, 220))}ms`,
    } as CSSProperties,
  }));
  bursts = [...bursts, { id, pieces }];
  emit();
  window.setTimeout(() => {
    bursts = bursts.filter((burst) => burst.id !== id);
    emit();
  }, 2200);
}
