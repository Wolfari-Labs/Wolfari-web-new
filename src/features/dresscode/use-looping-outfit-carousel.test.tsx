import { useCallback } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLoopingOutfitCarousel } from './use-looping-outfit-carousel';

const itemCount = 4;
const cardWidth = 240;
const cardStep = 260;
const cycle = itemCount * cardStep;

let now: number;
let nextFrame: number;
let frames: Map<number, FrameRequestCallback>;
let prefersReducedMotion: boolean;
let observers: (() => void)[];
let dimensions: { width: number; height: number };

function rect(left: number, width: number, height: number): DOMRect {
  return {
    x: left,
    y: 0,
    left,
    top: 0,
    right: left + width,
    bottom: height,
    width,
    height,
    toJSON: () => ({}),
  };
}

/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex -- Mirror the focusable native scroll region and its keyboard/drag handlers. */
function Harness({ onOpen = vi.fn() }: { onOpen?: () => void }) {
  const carousel = useLoopingOutfitCarousel(itemCount);
  const { viewportRef } = carousel;
  const attach = useCallback(
    (element: HTMLElement | null) => {
      viewportRef.current = element;
      if (!element) return;
      Object.defineProperty(element, 'clientWidth', { get: () => dimensions.width });
      Object.defineProperty(element, 'scrollWidth', { get: () => cycle * 3 });
      element.getBoundingClientRect = () => rect(0, dimensions.width, dimensions.height);
      [...element.children].forEach((child, index) => {
        (child as HTMLElement).getBoundingClientRect = () =>
          rect(index * cardStep - element.scrollLeft, cardWidth, dimensions.height);
      });
      const captured = new Set<number>();
      element.setPointerCapture = (id) => captured.add(id);
      element.hasPointerCapture = (id) => captured.has(id);
      element.releasePointerCapture = (id) => {
        captured.delete(id);
      };
    },
    [viewportRef],
  );
  return (
    <>
      <button type="button" onClick={carousel.scrollPrevious}>
        Previous
      </button>
      <button type="button" onClick={carousel.scrollNext}>
        Next
      </button>
      <section
        ref={attach}
        aria-label="Outfit carousel"
        aria-roledescription="carousel"
        tabIndex={0}
        onScroll={carousel.onScroll}
        onWheel={carousel.onWheel}
        onPointerDown={carousel.onPointerDown}
        onPointerMove={carousel.onPointerMove}
        onPointerUp={carousel.onPointerUp}
        onPointerCancel={carousel.onPointerCancel}
        onPointerLeave={carousel.onPointerLeave}
        onClickCapture={carousel.onClickCapture}
        onKeyDown={carousel.onKeyDown}
      >
        {Array.from({ length: itemCount * 3 }, (_, index) => (
          <article key={index}>
            <button type="button" onClick={onOpen}>
              Open outfit
            </button>
          </article>
        ))}
      </section>
    </>
  );
}
/* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */

function viewport() {
  return screen.getByRole('region', { name: 'Outfit carousel' });
}

function advanceFrame(element: HTMLElement, milliseconds = 16) {
  act(() => {
    now += milliseconds;
    const callbacks = [...frames.values()];
    frames.clear();
    callbacks.forEach((callback) => callback(now));
    fireEvent.scroll(element);
  });
}

/** Follow the visible motion across equivalent copies of the same catalog. */
function displacement(previous: number, current: number) {
  return ((((current - previous + cycle / 2) % cycle) + cycle) % cycle) - cycle / 2;
}

function finishMotion(element: HTMLElement) {
  const changes: number[] = [];
  let previous = element.scrollLeft;
  for (let index = 0; frames.size && index < 180; index += 1) {
    advanceFrame(element);
    changes.push(displacement(previous, element.scrollLeft));
    previous = element.scrollLeft;
  }
  expect(frames.size).toBe(0);
  return changes;
}

beforeEach(() => {
  now = 0;
  nextFrame = 0;
  frames = new Map();
  observers = [];
  prefersReducedMotion = false;
  dimensions = { width: 600, height: 280 };
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((callback: FrameRequestCallback) => {
      const id = ++nextFrame;
      frames.set(id, callback);
      return id;
    }),
  );
  vi.stubGlobal(
    'cancelAnimationFrame',
    vi.fn((id: number) => frames.delete(id)),
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: prefersReducedMotion,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: ResizeObserverCallback) {
        observers.push(() => callback([], this as unknown as ResizeObserver));
      }
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('looping outfit carousel motion', () => {
  it('keeps a previous-card movement continuous while crossing the loop seam', () => {
    render(<Harness />);
    const element = viewport();
    const initial = element.scrollLeft;
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(element.dataset.moving).toBe('true');
    const changes = finishMotion(element);
    expect(changes.every((change) => change <= 0.01)).toBe(true);
    expect(Math.max(...changes.map(Math.abs))).toBeLessThan(cardStep / 2);
    expect(changes.reduce((sum, change) => sum + change, 0)).toBeCloseTo(-cardStep, 0);
    expect(element.scrollLeft).toBeGreaterThan(initial);
    expect(element.dataset.moving).toBeUndefined();
  });

  it('preserves motion during fast repeated arrow presses and reaches every requested card', () => {
    render(<Harness />);
    const element = viewport();
    const next = screen.getByRole('button', { name: 'Next' });
    const initial = element.scrollLeft;
    fireEvent.click(next);
    const changes: number[] = [];
    let previous = initial;
    for (let index = 0; index < 5; index += 1) {
      advanceFrame(element);
      changes.push(displacement(previous, element.scrollLeft));
      previous = element.scrollLeft;
    }
    const beforeRetarget = changes.at(-1)!;
    fireEvent.click(next);
    fireEvent.click(next);
    advanceFrame(element);
    const afterRetarget = displacement(previous, element.scrollLeft);
    expect(afterRetarget).toBeGreaterThan(beforeRetarget / 2);
    changes.push(afterRetarget, ...finishMotion(element));
    expect(changes.every((change) => change >= -0.01)).toBe(true);
    expect(changes.reduce((sum, change) => sum + change, 0)).toBeCloseTo(cardStep * 3, 0);
  });

  it('moves immediately without scheduling animation when reduced motion is requested', () => {
    prefersReducedMotion = true;
    render(<Harness />);
    const element = viewport();
    const initial = element.scrollLeft;
    fireEvent.keyDown(element, { key: 'ArrowRight' });
    expect(displacement(initial, element.scrollLeft)).toBeCloseTo(cardStep);
    expect(frames.size).toBe(0);
    expect(element.dataset.moving).toBeUndefined();
  });

  it('cancels arrow movement for wheel input and waits for native scrolling to settle before rebasing', () => {
    render(<Harness />);
    const element = viewport();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    advanceFrame(element);
    fireEvent.wheel(element, { deltaX: 100 });
    expect(frames.size).toBe(0);
    element.scrollLeft = cycle - 40;
    fireEvent.scroll(element);
    expect(element.scrollLeft).toBe(cycle - 40);
    expect(element.dataset.moving).toBe('true');
    act(() => vi.advanceTimersByTime(139));
    expect(element.scrollLeft).toBe(cycle - 40);
    act(() => vi.advanceTimersByTime(1));
    expect(element.scrollLeft).toBe(cycle * 2 - 40);
    expect(element.dataset.moving).toBeUndefined();
  });

  it('does not restart an active movement when only the observed height changes', () => {
    render(<Harness />);
    const element = viewport();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    advanceFrame(element);
    advanceFrame(element);
    const position = element.scrollLeft;
    dimensions.height += 80;
    act(() => observers.forEach((notify) => notify()));
    expect(element.scrollLeft).toBe(position);
    expect(element.dataset.moving).toBe('true');
    expect(frames.size).toBeGreaterThan(0);
    finishMotion(element);
    expect(displacement(cycle + cardWidth / 3, element.scrollLeft)).toBeCloseTo(cardStep, 0);
  });

  it('cancels pending frames and idle work when the carousel unmounts', () => {
    const first = render(<Harness />);
    const animated = viewport();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(frames.size).toBeGreaterThan(0);
    first.unmount();
    expect(frames.size).toBe(0);
    expect(animated.dataset.moving).toBeUndefined();

    const second = render(<Harness />);
    const native = viewport();
    native.scrollLeft = cycle - 40;
    fireEvent.scroll(native);
    const position = native.scrollLeft;
    second.unmount();
    act(() => vi.advanceTimersByTime(1000));
    expect(native.scrollLeft).toBe(position);
    expect(native.dataset.moving).toBeUndefined();
  });
});
