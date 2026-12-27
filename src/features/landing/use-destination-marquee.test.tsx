import { act, fireEvent, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDestinationMarquee } from './use-destination-marquee';

const frames = new Map<number, FrameRequestCallback>();
const mediaListeners = new Set<() => void>();
const observers: ResizeObserverMock[] = [];
const intersections: IntersectionObserverMock[] = [];
let frameId = 0;
let eligible = true;
let reduced = false;

class ResizeObserverMock {
  disconnect = vi.fn();
  observe = vi.fn();

  constructor(private callback: ResizeObserverCallback) {
    observers.push(this);
  }

  notify() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

class IntersectionObserverMock {
  disconnect = vi.fn();
  observe = vi.fn();

  constructor(private callback: IntersectionObserverCallback) {
    intersections.push(this);
  }

  setVisible(isIntersecting: boolean) {
    this.callback(
      [{ isIntersecting } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
}

function step(time: number) {
  act(() => {
    const pending = [...frames.values()];
    frames.clear();
    for (const callback of pending) callback(time);
  });
}

function connectTrack(viewportWidth = 1000, groupWidth = 2000) {
  const track = document.createElement('div');
  const group = document.createElement('div');
  track.append(group);
  track.style.columnGap = '20px';
  let left = 0;
  const maxScroll = groupWidth * 2 + 20 - viewportWidth;
  Object.defineProperties(track, {
    clientWidth: { value: viewportWidth },
    scrollWidth: { value: groupWidth * 2 + 20 },
    scrollLeft: {
      get: () => left,
      // Reproduce native whole-pixel scroll rounding to catch lost fractional updates.
      set: (value: number) => {
        left = Math.max(0, Math.min(maxScroll, Math.round(value)));
      },
    },
  });
  vi.spyOn(group, 'getBoundingClientRect').mockImplementation(
    () => new DOMRect(0, 0, groupWidth, 300),
  );
  const scrollTo = vi.fn((options: ScrollToOptions) => {
    track.scrollLeft = options.left ?? 0;
  });
  const scrollBy = vi.fn((options: ScrollToOptions) => {
    track.scrollLeft += options.left ?? 0;
  });
  Object.defineProperties(track, {
    scrollTo: { value: scrollTo },
    scrollBy: { value: scrollBy },
  });
  const view = renderHook(() => useDestinationMarquee());
  act(() => view.result.current.scroller.setTrack(track));
  return { ...view, track, group, scrollTo, scrollBy, maxScroll };
}

beforeEach(() => {
  frames.clear();
  mediaListeners.clear();
  observers.length = 0;
  intersections.length = 0;
  frameId = 0;
  eligible = true;
  reduced = false;
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
  vi.stubGlobal('IntersectionObserver', IntersectionObserverMock);
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn((callback: FrameRequestCallback) => {
      frames.set(++frameId, callback);
      return frameId;
    }),
  );
  vi.stubGlobal(
    'cancelAnimationFrame',
    vi.fn((id: number) => frames.delete(id)),
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      get matches() {
        return query === '(prefers-reduced-motion: reduce)' ? reduced : eligible && !reduced;
      },
      addEventListener: (_event: string, listener: () => void) => mediaListeners.add(listener),
      removeEventListener: (_event: string, listener: () => void) =>
        mediaListeners.delete(listener),
    })),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('destination marquee', () => {
  it('moves twenty pixels per second despite native scroll rounding and joins the copies smoothly', () => {
    const { track, result } = connectTrack();
    expect(result.current.canAnimate).toBe(true);
    step(0);
    for (let frame = 1; frame <= 60; frame++) step((frame * 1000) / 60);
    expect(track.scrollLeft).toBe(20);

    track.scrollLeft = 2019;
    for (let frame = 61; frame <= 67; frame++) step((frame * 1000) / 60);
    expect(track.scrollLeft).toBeGreaterThanOrEqual(0);
    expect(track.scrollLeft).toBeLessThan(3);
  });

  it('pauses while hovered and resumes from the same position when the mouse leaves', () => {
    const { result, track } = connectTrack();
    const hoverView = render(<div {...result.current.interactionProps} />);
    const region = hoverView.container.firstElementChild!;

    step(0);
    step(50);
    expect(track.scrollLeft).toBe(1);

    fireEvent.mouseEnter(region);
    expect(result.current.paused).toBe(false);
    expect(frames.size).toBe(0);
    step(100);
    expect(track.scrollLeft).toBe(1);

    fireEvent.mouseLeave(region);
    expect(frames.size).toBe(1);
    step(100_000);
    expect(track.scrollLeft).toBe(1);
    step(100_050);
    expect(track.scrollLeft).toBe(2);

    fireEvent.mouseEnter(region);
    act(() => result.current.togglePaused());
    fireEvent.mouseLeave(region);
    expect(result.current.paused).toBe(true);
    expect(frames.size).toBe(0);

    fireEvent.mouseEnter(region);
    act(() => result.current.togglePaused());
    expect(result.current.paused).toBe(false);
    expect(frames.size).toBe(0);

    fireEvent.mouseLeave(region);
    expect(frames.size).toBe(1);
    step(200_000);
    step(200_050);
    expect(track.scrollLeft).toBe(3);
  });

  it('pauses while focus remains inside the strip', () => {
    const { result } = connectTrack();
    const focusView = render(
      <div {...result.current.interactionProps}>
        <button type="button">Inside strip</button>
      </div>,
    );
    const focusRegion = focusView.container.firstElementChild!;
    const child = focusView.getByRole('button', { name: 'Inside strip' });
    fireEvent.focusIn(focusRegion);
    expect(frames.size).toBe(0);
    fireEvent.focusOut(focusRegion, { relatedTarget: child });
    expect(frames.size).toBe(0);
    fireEvent.focusOut(focusRegion, { relatedTarget: null });
    expect(frames.size).toBe(1);
  });

  it('stops when the motion query changes and makes reduced-motion arrow moves immediate', () => {
    const { result, scrollBy } = connectTrack();
    act(() => {
      reduced = true;
      for (const listener of mediaListeners) listener();
    });
    expect(result.current.canAnimate).toBe(false);
    expect(frames.size).toBe(0);
    act(() => result.current.scroller.scroll(1));
    expect(scrollBy).toHaveBeenCalledWith({ left: 800, behavior: 'instant' });

    act(() => {
      reduced = false;
      eligible = false;
      for (const listener of mediaListeners) listener();
    });
    expect(result.current.canAnimate).toBe(false);
    act(() => {
      eligible = true;
      for (const listener of mediaListeners) listener();
    });
    expect(result.current.canAnimate).toBe(true);
    expect(result.current.paused).toBe(true);
    expect(frames.size).toBe(0);
  });

  it('does not autoplay a group that fits the viewport and rechecks when it grows', () => {
    const { result, group } = connectTrack(2000, 2000);
    expect(result.current.canAnimate).toBe(false);
    expect(frames.size).toBe(0);
    vi.mocked(group.getBoundingClientRect).mockReturnValue(new DOMRect(0, 0, 2500, 300));
    act(() => {
      for (const observer of observers) observer.notify();
    });
    expect(result.current.canAnimate).toBe(true);
    expect(frames.size).toBe(1);
  });

  it('keeps manual arrows inside a two-copy loop even when the viewport almost fits the group', () => {
    const { result, track, scrollTo, maxScroll } = connectTrack(1900, 2000);
    act(() => result.current.scroller.scroll(-1));
    expect(result.current.paused).toBe(true);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 1920, behavior: 'smooth' });
    track.scrollLeft = 2019;
    act(() => result.current.scroller.scroll(1));
    const lastMove = scrollTo.mock.lastCall![0];
    expect(lastMove.left).toBeLessThanOrEqual(maxScroll);
    expect(lastMove.left).toBeGreaterThan(2019);
  });

  it('holds still while the page scrolls and carries on once it has settled', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { track } = connectTrack();
      step(0);
      step(50);
      expect(track.scrollLeft).toBe(1);

      fireEvent.scroll(window);
      expect(frames.size).toBe(0);
      act(() => vi.advanceTimersByTime(150));
      fireEvent.scroll(window);
      act(() => vi.advanceTimersByTime(150));
      expect(frames.size).toBe(0);

      act(() => vi.advanceTimersByTime(50));
      expect(frames.size).toBe(1);
      step(100_000);
      expect(track.scrollLeft).toBe(1);
      step(100_050);
      expect(track.scrollLeft).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels offscreen work, avoids a time jump on return and cleans up subscriptions', () => {
    const { track, unmount } = connectTrack();
    step(0);
    step(50);
    expect(track.scrollLeft).toBe(1);
    act(() => intersections[0]!.setVisible(false));
    expect(frames.size).toBe(0);
    act(() => intersections[0]!.setVisible(true));
    step(100_000);
    expect(track.scrollLeft).toBe(1);

    unmount();
    expect(frames.size).toBe(0);
    expect(mediaListeners.size).toBe(0);
    for (const observer of [...observers, ...intersections])
      expect(observer.disconnect).toHaveBeenCalledOnce();
  });
});
