import { useSyncExternalStore } from 'react';
import { getBursts, subscribe } from './confetti';

/** Mount once near the root; draws the bursts started with `celebrate()`. */
export function ConfettiHost() {
  const current = useSyncExternalStore(subscribe, getBursts, getBursts);
  if (current.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[80] overflow-hidden" aria-hidden="true">
      {current.map((burst) =>
        burst.pieces.map((piece, index) => (
          <span
            key={`${burst.id}-${index}`}
            className={`confetti-piece absolute top-[42%] left-1/2 opacity-0 ${piece.className}`}
            style={piece.style}
          />
        )),
      )}
    </div>
  );
}
