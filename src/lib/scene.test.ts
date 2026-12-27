import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sweep, turnLeaves } from './scene';

const root = document.documentElement;
const reduceMotion = (matches: boolean) => vi.stubGlobal('matchMedia', () => ({ matches }));

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'startViewTransition');
  Reflect.deleteProperty(root, 'animate');
  delete root.dataset.scene;
});

it('just makes the change where the browser cannot keep a picture of the page', () => {
  reduceMotion(false);
  const change = vi.fn();
  sweep(null, change);
  turnLeaves('next', 12, change);
  expect(change).toHaveBeenCalledTimes(2);
  expect(root).not.toHaveAttribute('data-scene');
});

describe('where the browser can', () => {
  const played: { part: string; delay: number; cancel: () => void }[] = [];
  let ends: (() => void)[] = [];
  const start = vi.fn((change: () => void) => {
    change();
    return {
      ready: Promise.resolve(),
      finished: new Promise<void>((resolve) => ends.push(resolve)),
    };
  });

  beforeEach(() => {
    played.length = 0;
    ends = [];
    start.mockClear();
    Object.assign(document, { startViewTransition: start });
    Object.assign(root, {
      animate: (_: Keyframe[], options: KeyframeAnimationOptions) => {
        const one = {
          part: options.pseudoElement ?? '',
          delay: Number(options.delay ?? 0),
          cancel: vi.fn(),
        };
        played.push(one);
        return one;
      },
    });
  });

  it('makes the change with no effect when motion is unwelcome', () => {
    reduceMotion(true);
    const change = vi.fn();
    sweep(null, change);
    expect(change).toHaveBeenCalledOnce();
    expect(start).not.toHaveBeenCalled();
  });

  it('turns the leaves one after the other and tidies up at the end', async () => {
    reduceMotion(false);
    const change = vi.fn();
    turnLeaves('next', 3, change);
    expect(change).toHaveBeenCalledOnce();
    expect(root.dataset.scene).toBe('leaf-next');
    await vi.waitFor(() => expect(played).toHaveLength(3));
    expect(played.map(({ part }) => part)).toEqual([
      '::view-transition-old(leaf-0)',
      '::view-transition-old(leaf-1)',
      '::view-transition-old(leaf-2)',
    ]);
    expect(played[0]!.delay).toBeLessThan(played[1]!.delay);
    ends[0]!();
    await vi.waitFor(() => expect(root).not.toHaveAttribute('data-scene'));
    for (const one of played) expect(one.cancel).toHaveBeenCalledOnce();
  });

  it('keeps the mark of the newer effect when an older one ends', async () => {
    reduceMotion(false);
    turnLeaves('next', 1, vi.fn());
    turnLeaves('back', 1, vi.fn());
    ends[0]!();
    await vi.waitFor(() => expect(played[0]!.cancel).toHaveBeenCalled());
    expect(root.dataset.scene).toBe('leaf-back');
    ends[1]!();
    await vi.waitFor(() => expect(root).not.toHaveAttribute('data-scene'));
  });
});
