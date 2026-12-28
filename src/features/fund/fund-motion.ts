import { createContext, useContext, useState, useSyncExternalStore } from 'react';

const EASE = 'cubic-bezier(.2,.9,.25,1)';
type Point = [number, number];
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** No motion: the reader asked for less of it, or this is not a browser that can animate. */
export const still = () =>
  typeof Element.prototype.animate !== 'function' ||
  (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true);

/** Where each coin lies in the jar: rows of 7 then 6, filled from the middle outwards. */
export const SLOTS = Array.from({ length: 10 }, (_, row) => {
  const count = row % 2 ? 6 : 7;
  const middle = (count - 1) / 2;
  return Array.from({ length: count }, (_unused, index) => index)
    .sort((first, second) => Math.abs(first - middle) - Math.abs(second - middle))
    .map((index) => ({ x: 36 - count * 4 + index * 8, y: 5 + row * 7 }));
}).flat();

const COINS = [50_000, 100_000, 200_000, 500_000, 1_000_000, 2_000_000, 5_000_000, 10_000_000];
/** What one coin stands for, so that the most the Fund has held still fits in the jar. */
export const coinValue = (most: bigint) =>
  BigInt(COINS.find((value) => most <= BigInt(value) * 52n) ?? 50_000_000);
export const coinsIn = (amount: bigint, value: bigint) =>
  amount <= 0n ? 0 : Math.min(SLOTS.length, Number((amount + value - 1n) / value));

const along = (a: Point, b: Point, c: Point, d: Point, u: number): Point => {
  const v = 1 - u;
  const at = (i: 0 | 1) =>
    v * v * v * a[i] + 3 * v * v * u * b[i] + 3 * v * u * u * c[i] + u * u * u * d[i];
  return [at(0), at(1)];
};
/** One frame of a coin on its way, turning as it goes. */
const coin = (at: Point, time: number, opacity: number, size: number): Keyframe => {
  const turn = Math.cos(time * Math.PI * 6);
  const width = (turn < 0 ? -1 : 1) * Math.max(0.2, Math.abs(turn)) * size;
  return {
    opacity,
    transform: `translate(${at[0].toFixed(1)}px,${at[1].toFixed(1)}px) scale(${width.toFixed(2)},${size.toFixed(2)})`,
  };
};

/**
 * Everything that moves on the Fund page. It only draws: figures and lists come from the server,
 * and with reduced motion (or in tests) every method does nothing and nothing is held back.
 *
 * Parts are found by data attributes: `data-num` a card's amount, `data-jar` the jar, `data-slot`
 * the coins lying in it, `data-coin` the ones that fly.
 */
export class FundMotion {
  private root: HTMLElement | null = null;
  private held = new Set<string>();
  private listeners = new Set<() => void>();
  private timers = new Set<number>();
  private goal: { selector: string; then?: (after: number) => void; refund?: boolean } | null =
    null;

  attach = (root: HTMLElement | null) => {
    this.root = root;
    if (root) return;
    this.timers.forEach((timer) => window.clearTimeout(timer));
    this.timers.clear();
    this.held.clear();
  };

  /* ---- Lists that stay as they are while something flies to or from them. ---- */

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  isHeld = (key: string) => this.held.has(key);
  /** Keeps a list on screen as it is; lets go by itself if nothing releases it. */
  hold(...keys: string[]) {
    if (still() || !this.root) return;
    keys.forEach((key) => this.held.add(key));
    this.listeners.forEach((listener) => listener());
    this.later(8000, () => this.release(...keys));
  }
  release(...keys: string[]) {
    if (!keys.filter((key) => this.held.delete(key)).length) return;
    this.listeners.forEach((listener) => listener());
  }

  /* ---- Small tools. ---- */

  later(ms: number, run: () => void) {
    if (still()) return run();
    const timer = window.setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }
  one(selector: string) {
    return this.root?.querySelector<HTMLElement>(selector) ?? null;
  }
  all(selector: string) {
    return [...(this.root?.querySelectorAll<HTMLElement>(selector) ?? [])];
  }
  /** Where an element is, measured from the page's own corner. */
  box(element: Element): Box {
    const from = this.root?.getBoundingClientRect() ?? new DOMRect();
    const to = element.getBoundingClientRect();
    return { x: to.left - from.left, y: to.top - from.top, w: to.width, h: to.height };
  }
  go(element: Element | null | undefined, frames: Keyframe[], options: KeyframeAnimationOptions) {
    if (!element || still()) return;
    element.animate(frames, { fill: 'backwards', easing: EASE, ...options });
  }
  /** Flies along an arc; `turn` points it where it is going. */
  private arc(
    element: Element | null,
    from: Point,
    to: Point,
    options: { up: number; ms: number; turn?: boolean; shrink?: number },
  ) {
    if (!element || still()) return;
    const at = (t: number): Point => [
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t - Math.sin(Math.PI * t) * options.up,
    ];
    const frames = Array.from({ length: 21 }, (_, step): Keyframe => {
      const t = step / 20;
      const [x, y] = at(t);
      const ahead = at(Math.min(1, t + 0.02));
      const behind = at(Math.max(0, t - 0.02));
      const angle = options.turn
        ? (Math.atan2(ahead[1] - behind[1], ahead[0] - behind[0]) * 180) / Math.PI + 45
        : 0;
      return {
        opacity: step === 0 || step === 20 ? 0 : 1,
        transform: `translate(${x}px,${y}px) rotate(${angle}deg) scale(${1 - (options.shrink ?? 0) * t})`,
      };
    });
    element.animate(frames, { duration: options.ms, easing: 'cubic-bezier(.45,.05,.35,1)' });
  }
  /** A card's amount bows slightly when money reaches it. */
  nod(card: string, delay = 0) {
    this.go(
      this.one(`[data-num="${card}"]`),
      [{ transform: 'none' }, { transform: 'scale(1.08)' }, { transform: 'none' }],
      { duration: 320, delay },
    );
  }
  /** Writes an amount on the flying label. */
  private ghost(text: string) {
    const label = this.one('[data-ghost]');
    if (label?.firstElementChild) label.firstElementChild.textContent = text;
    return label;
  }

  /**
   * Brings a part of the page into view, lights it up and moves the focus there. Works without
   * motion too: whoever asked for it has to see where they were taken.
   */
  reveal(selector: string, focus = true) {
    const target = this.one(selector);
    if (!target) return;
    target.scrollIntoView?.({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
    if (focus) {
      // The part, not one of its buttons: the first of them may be the one that refuses.
      target.tabIndex = -1;
      target.style.outline = 'none';
      target.focus({ preventScroll: true });
    }
    this.go(
      target,
      [
        { boxShadow: '0 0 0 0 var(--sun)' },
        { boxShadow: '0 0 0 4px var(--sun)', offset: 0.25 },
        { boxShadow: '0 0 0 4px var(--sun)', offset: 0.7 },
        { boxShadow: '0 0 0 0 var(--sun)' },
      ],
      { duration: 1600, easing: 'ease' },
    );
  }

  /* ---- Changing tabs. ---- */

  /** The old content steps aside, then `change` puts the new one in. */
  leave(way: 1 | -1, change: () => void) {
    const panel = this.one('[data-panel]');
    if (!panel || still()) return change();
    const out = panel.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: `translateX(${-26 * way}px)` },
      ],
      { duration: 130, easing: 'ease-in', fill: 'forwards' },
    );
    this.later(130, () => {
      change();
      this.later(20, () => out.cancel());
    });
  }
  /** The new content follows from the other side, one part after another. */
  arrive(way: 1 | -1) {
    this.all('[data-slide]').forEach((part, index) =>
      this.go(
        part,
        [
          { opacity: 0, transform: `translateX(${44 * way}px)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 380, delay: index * 60 },
      ),
    );
  }

  /* ---- Amounts that show the way. ---- */

  /** The amount owed flies from its card to the reader's own line, which lights up. */
  guide(amount: string, from: Box | null, row: string) {
    const target = this.one(`[data-amt="${row}"]`);
    if (!from || !target || still()) return;
    const label = this.ghost(amount);
    const to = this.box(target);
    this.arc(
      label,
      [from.x - 12, from.y],
      [to.x + to.w - (label?.offsetWidth ?? 0) + 12, to.y - 4],
      { up: 46, ms: 760 },
    );
    this.go(target, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: 700 });
    this.go(
      this.one(`[data-glow="${row}"]`),
      [{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }],
      { duration: 1500, delay: 680, easing: 'ease' },
    );
    this.go(
      this.one(`[data-pay="${row}"]`),
      [{ transform: 'none' }, { transform: 'scale(1.08)' }, { transform: 'none' }],
      { duration: 340, delay: 860 },
    );
  }
  /** An expense sent for approval: its amount flies up to the card that counts it. */
  toWaiting(expense: string, amount: string) {
    const from = this.one(`[data-cost="${expense}"]`);
    const to = this.one('[data-num="wait"]');
    if (!from || !to || still()) return;
    const a = this.box(from);
    const b = this.box(to);
    this.arc(this.ghost(amount), [a.x, a.y + 4], [b.x, b.y], { up: 40, ms: 700 });
    this.nod('wait', 640);
  }
  /** The QR code folds up into a paper plane that lands on the reader's own line. */
  plane(from: Element | null, row: string) {
    const to = this.one(`[data-chip="${row}"]`);
    if (!from || !to || still()) return;
    const a = this.box(from);
    const b = this.box(to);
    this.arc(this.one('[data-plane]'), [a.x + a.w / 2, a.y + a.h / 2], [b.x + b.w / 2, b.y + 12], {
      up: 70,
      ms: 760,
      turn: true,
      shrink: 0.45,
    });
  }

  /* ---- Coins: each follows the same curve a few hundredths apart, so they pour. ---- */

  /**
   * Says where the next change of the balance comes from or goes to, and what follows the coins.
   * `refund`: the money kept aside, whose coins have their own colour.
   */
  expect(selector: string, then?: (after: number) => void, refund = false) {
    this.goal = { selector, then, refund };
  }
  forget() {
    this.goal = null;
  }
  /** The balance changed from `before` to `after` coins; pour them if someone said between where. */
  pour(before: number, after: number) {
    const goal = this.goal;
    this.goal = null;
    if (!goal) return;
    const other = this.one(goal.selector);
    this.root?.toggleAttribute('data-refund', goal.refund ?? false);
    const ms =
      !other || before === after || still()
        ? 0
        : after > before
          ? this.pourIn(other, before, after)
          : this.pourOut(other, before, after);
    goal.then?.(ms);
  }
  private jar() {
    const jar = this.one('[data-jar]');
    if (!jar) return null;
    const { top, bottom } = jar.getBoundingClientRect();
    if (top < 0 || bottom > window.innerHeight)
      jar.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const at = this.box(jar);
    return { jar, at, mouth: [at.x + 32, at.y - 16] as Point };
  }
  private slot(jar: Box, index: number): Point {
    const place = SLOTS[index] ?? { x: 0, y: 0 };
    return [jar.x + place.x, jar.y + 92 - place.y];
  }
  private pourIn(source: Element, from: number, to: number) {
    const found = this.jar();
    if (!found) return 0;
    const { jar, at, mouth } = found;
    const s = this.box(source);
    const start: Point = [s.x + s.w / 2 - 4, s.y + s.h / 2 - 4];
    const flying = this.all('[data-coin]');
    const lying = this.all('[data-jar] [data-slot]');
    const duration = 980;
    for (let index = from; index < to; index++) {
      const nth = index - from;
      const sway = Math.sin(nth * 2.3) * 7;
      const delay = nth * 48;
      const end = this.slot(at, index);
      const frames = Array.from({ length: 35 }, (_, step): Keyframe => {
        const t = step / 34;
        const size = 1 + 1.1 * Math.min(1, (1 - t) / 0.4);
        if (t < 0.68)
          return coin(
            along(
              start,
              [start[0] + 190 + sway, start[1] - 40],
              [mouth[0] + 150 + sway, mouth[1] - 70],
              mouth,
              t / 0.68,
            ),
            t,
            step ? 1 : 0,
            size,
          );
        const v = (t - 0.68) / 0.32;
        const drop = Math.min(1, v / 0.7);
        const hop = v > 0.7 ? Math.sin((Math.PI * (v - 0.7)) / 0.3) * 6 : 0;
        return coin(
          [
            mouth[0] + (end[0] - mouth[0]) * drop,
            mouth[1] + (end[1] - mouth[1]) * drop * drop - hop,
          ],
          t,
          1,
          size,
        );
      });
      flying[index]?.animate(frames, { duration, delay, easing: 'linear' });
      this.go(lying[index], [{ opacity: 0 }, { opacity: 0 }], {
        duration,
        delay,
        easing: 'linear',
      });
    }
    this.go(
      jar,
      [
        { transform: 'none' },
        { transform: 'translateY(2px) scale(1.03,.98)' },
        { transform: 'none' },
      ],
      { duration: 260, delay: 900 + (to - from) * 48 },
    );
    return duration + (to - from) * 48;
  }
  private pourOut(target: Element, from: number, to: number) {
    const found = this.jar();
    if (!found) return 0;
    const { at, mouth } = found;
    const t0 = this.box(target);
    const goal: Point = [t0.w < 70 ? t0.x + t0.w / 2 - 4 : t0.x + 56, t0.y + t0.h / 2 - 4];
    const far = goal[1] - mouth[1] > 60;
    const flying = this.all('[data-coin]');
    for (let index = from - 1; index >= to; index--) {
      const nth = from - 1 - index;
      const sway = Math.sin(nth * 2.3) * 7;
      const start = this.slot(at, index);
      const frames = Array.from({ length: 35 }, (_, step): Keyframe => {
        const t = step / 34;
        const v = t / 0.25;
        const place: Point =
          t < 0.25
            ? [
                start[0] + (mouth[0] - start[0]) * v,
                start[1] + (mouth[1] - start[1]) * (1 - (1 - v) * (1 - v)),
              ]
            : along(
                mouth,
                [mouth[0] + (far ? 10 : 90), mouth[1] - 74 + sway],
                [goal[0] - (far ? 0 : 60) + sway, goal[1] - 150],
                goal,
                (t - 0.25) / 0.75,
              );
        return coin(place, t, step === 34 ? 0 : 1, 1 + 1.1 * Math.min(1, t / 0.3));
      });
      flying[index]?.animate(frames, {
        duration: 1050,
        delay: nth * 38,
        easing: 'linear',
        fill: 'backwards',
      });
    }
    return 1000 + (from - to) * 38;
  }

  /* ---- Lists. ---- */

  /** A thread runs down a list and each line springs up as it is reached. */
  thread(list: Element | null) {
    if (!list || still()) return;
    const lines = [...list.querySelectorAll('[data-line]')];
    const ms = 260 + lines.length * 110;
    this.go(
      list.querySelector('[data-thread]'),
      [{ transform: 'scaleY(0)' }, { transform: 'none' }],
      { duration: ms, delay: 180, easing: 'linear' },
    );
    lines.forEach((line, index) => {
      const delay = 180 + (index / lines.length) * ms;
      this.go(
        line.querySelector('[data-dot]'),
        [
          { transform: 'scale(0)' },
          { transform: 'scale(1.2)', offset: 0.65 },
          { transform: 'none' },
        ],
        { duration: 300, delay },
      );
      this.go(
        line.querySelector('[data-text]'),
        [
          { opacity: 0, transform: 'translateX(-10px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 260, delay: delay + 40 },
      );
      this.go(line.querySelector('[data-sum]'), [{ opacity: 0 }, { opacity: 1 }], {
        duration: 260,
        delay: delay + 90,
      });
    });
  }
}

const Motion = createContext<FundMotion>(new FundMotion());
export const FundMotionProvider = Motion.Provider;
export const useFundMotion = () => useContext(Motion);

/** The latest value, or the one before it while the page holds `key` back for something in flight. */
export function useHeld<T>(key: string, value: T): T {
  const motion = useFundMotion();
  const held = useSyncExternalStore(motion.subscribe, () => motion.isHeld(key));
  const [kept, setKept] = useState(value);
  if (!held && kept !== value) setKept(value);
  return held ? kept : value;
}

/** How many coins the Fund's money makes. A coin only ever grows in value while the page is open. */
export function useCoins(balance: bigint, reserved: bigint) {
  const [most, setMost] = useState(balance);
  if (balance > most) setMost(balance);
  const value = coinValue(most > balance ? most : balance);
  const coins = coinsIn(balance, value);
  return { value, coins, kept: Math.min(coins, coinsIn(reserved, value)) };
}
