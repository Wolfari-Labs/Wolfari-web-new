import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

/** `index` counts the day's other activities above the slot; null means "wherever its time fits". */
export interface Target {
  date: string;
  index: number | null;
  /** Over the day's button rather than in its list. */
  tab: boolean;
}
/** In the list it stays a row, in the whole trip a card; elsewhere it folds into a small chip. */
export type Pose = 'row' | 'card' | 'chip' | 'dock';
export interface Held {
  id: string;
  target: Target | null;
  pose: Pose;
  width: number;
  height: number;
}

interface Hooks {
  /** The floating sheet, once it is on screen. */
  sheet: () => HTMLElement | null;
  change: (held: Held | null) => void;
  drop: (held: Held) => void;
  /** Whether holding over this day's button opens it, and doing so. */
  opens: (date: string) => boolean;
  open: (date: string) => void;
}

/** Tilt of each pose, in degrees; the far end hangs a little, like paper held at one edge. */
const TILT: Record<Pose, number> = { row: 1.4, card: 2.6, chip: 2.4, dock: 2.4 };
const START = 6;
const OPEN_AFTER = 700;
const EDGE = 64;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
export const rowOf = (id: string) =>
  all('[data-row]').find((row) => row.dataset.row === id) ?? null;
const faceOf = (row: HTMLElement) => row.querySelector<HTMLElement>('[data-face]') ?? row;

function scrollerOf(element: HTMLElement, axis: 'x' | 'y') {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(node);
    const scrolls = (axis === 'x' ? overflowX : overflowY) === 'auto';
    const more =
      axis === 'x' ? node.scrollWidth > node.clientWidth : node.scrollHeight > node.clientHeight;
    if (scrolls && more) return node;
  }
  return null;
}

/**
 * Follows one press from the moment it starts until it is dropped or cancelled. A press that never
 * travels stays a click. Everything that changes with each pointer move is written straight to the
 * sheet; React only hears about a new slot or a new pose. Returns a way to stop early.
 */
function hold(event: ReactPointerEvent, id: string, row: HTMLElement, hooks: Hooks) {
  const face = faceOf(row);
  const box = face.getBoundingClientRect();
  const card = row.dataset.shape === 'card';
  // The sheet is a little wider than the row, so its ribbon lines up with the list's.
  const base = card
    ? { left: box.left, top: box.top, width: box.width, height: box.height }
    : { left: box.left - 8, top: box.top, width: box.width + 18, height: box.height };
  const { pointerId, clientX: startX, clientY: startY } = event;
  const grabbed = { x: startX - base.left, y: startY - base.top };
  const side = grabbed.x > base.width / 2 ? -1 : 1;
  let x = startX;
  let y = startY;
  let held: Held | null = null;
  let over: string | null = null;
  let wait: number | undefined;
  let frame = 0;
  let drawn: { pose: Pose; x: number; y: number } | null = null;
  const swing = { angle: 0, speed: 0, at: 0, x, y, vx: 0, vy: 0 };
  const scrollY = scrollerOf(row, 'y');
  const scrollX = scrollerOf(row, 'x');

  function targetAt(): Target | null {
    const inside = (rect: DOMRect, margin: number) =>
      x >= rect.left - margin &&
      x <= rect.right + margin &&
      y >= rect.top - margin &&
      y <= rect.bottom + margin;
    const tab = all('[data-tab]').find((item) => inside(item.getBoundingClientRect(), 3));
    if (tab?.dataset.tab) return { date: tab.dataset.tab, index: null, tab: true };
    for (const zone of all('[data-zone]')) {
      const { zone: date } = zone.dataset;
      if (!date) continue;
      const rect = zone.getBoundingClientRect();
      const beside = card ? 12 : 48;
      if (x < rect.left - beside || x > rect.right + beside) continue;
      if (y < rect.top - (card ? 80 : 32) || y > rect.bottom + 160) continue;
      // Compare the middle of the sheet with the middle of each row, where the rows will rest.
      const middle = y - grabbed.y + base.height / 2 - rect.top;
      const index = [...zone.querySelectorAll<HTMLElement>('[data-row]')].filter(
        (item) => item.dataset.row !== id && item.offsetTop + item.offsetHeight / 2 < middle,
      ).length;
      return { date, index, tab: false };
    }
    return null;
  }

  function aim() {
    const target = targetAt();
    const tab = target?.tab ? target.date : null;
    if (tab !== over) {
      over = tab;
      window.clearTimeout(wait);
      if (tab && hooks.opens(tab)) wait = window.setTimeout(() => hooks.open(tab), OPEN_AFTER);
    }
    const pose: Pose = target?.tab ? 'dock' : card ? 'card' : target ? 'row' : 'chip';
    if (
      !held ||
      held.pose !== pose ||
      held.target?.date !== target?.date ||
      held.target?.index !== target?.index ||
      held.target?.tab !== target?.tab
    ) {
      held = { id, target, pose, width: base.width, height: base.height };
      hooks.change(held);
    }
    draw();
  }

  /** Moves the sheet. In the list it keeps to its column and only drifts a little sideways. */
  function draw() {
    const sheet = hooks.sheet();
    if (!sheet || !held || sheet.dataset.pose !== held.pose) return;
    const { pose } = held;
    let left = x - grabbed.x;
    let top = y - grabbed.y;
    if (pose === 'row') {
      const pull = left - base.left;
      left = base.left + Math.sign(pull) * 8 * (1 - 1 / (Math.abs(pull) / 90 + 1));
    } else if (pose !== 'card') {
      const width = sheet.offsetWidth;
      const tab = pose === 'dock' && all('[data-tab]').find((item) => item.dataset.tab === over);
      if (tab) {
        const rect = tab.getBoundingClientRect();
        left = rect.left + rect.width / 2 - width / 2;
        top = rect.bottom + 14;
      } else {
        left = x - Math.min(grabbed.x, 26);
        top = y - 22;
      }
      left = Math.max(12, Math.min(window.innerWidth - width - 12, left));
    }
    sheet.style.transform = `translate(${left}px, ${top}px)`;
    const paper = sheet.firstElementChild;
    if (drawn && drawn.pose !== pose && paper && 'animate' in paper && !still())
      paper.animate(
        [{ translate: `${drawn.x - left}px ${drawn.y - top}px` }, { translate: '0px 0px' }],
        { duration: 180, easing: EASE },
      );
    drawn = { pose, x: left, y: top };
  }

  /** One frame: scroll near the edges and let the sheet sway behind the hand, then settle. */
  function tick(now: number) {
    frame = window.requestAnimationFrame(tick);
    const push = (at: number, from: number, to: number) =>
      at < from + EDGE ? -9 : at > to - EDGE ? 9 : 0;
    if (scrollY && held?.pose !== 'dock') {
      const rect = scrollY.getBoundingClientRect();
      const before = scrollY.scrollTop;
      scrollY.scrollTop += push(y, rect.top, rect.bottom);
      if (scrollY.scrollTop !== before) aim();
    }
    if (scrollX) {
      const rect = scrollX.getBoundingClientRect();
      const before = scrollX.scrollLeft;
      scrollX.scrollLeft += push(x, rect.left, rect.right);
      if (scrollX.scrollLeft !== before) aim();
    }
    const paper = hooks.sheet()?.firstElementChild;
    if (!held || still() || !(paper instanceof HTMLElement)) return;
    const step = Math.min(32, now - (swing.at || now - 16)) || 16;
    swing.at = now;
    swing.vx += ((x - swing.x) / step - swing.vx) * 0.35;
    swing.vy += ((y - swing.y) / step - swing.vy) * 0.35;
    swing.x = x;
    swing.y = y;
    const rest = TILT[held.pose];
    const most = rest * 2.1;
    const lean =
      held.pose === 'row'
        ? side * Math.max(0.15, Math.min(most, rest - swing.vy * 1.3))
        : Math.max(
            -most,
            Math.min(most, rest * (held.pose === 'card' ? side : 1) + swing.vx * 2.4),
          );
    const seconds = step / 1000;
    swing.speed += ((lean - swing.angle) * 210 - swing.speed * 17) * seconds;
    swing.angle += swing.speed * seconds;
    paper.style.setProperty('--tilt', `${swing.angle.toFixed(2)}deg`);
  }

  function move(next: PointerEvent) {
    if (next.pointerId !== pointerId) return;
    x = next.clientX;
    y = next.clientY;
    if (!held) {
      if (Math.hypot(x - startX, y - startY) < START) return;
      window.getSelection()?.removeAllRanges();
      // The row may leave its list while it is dragged; the page keeps hearing the pointer.
      try {
        document.body.setPointerCapture(pointerId);
      } catch {
        // Already released: the pointer ends on its own.
      }
      frame = window.requestAnimationFrame(tick);
    }
    next.preventDefault();
    aim();
  }

  function stop() {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', key, true);
    window.clearTimeout(wait);
    window.cancelAnimationFrame(frame);
  }

  /** The sheet itself flies to where the row now is (or into the day it was dropped on). */
  function settle(target: Target | null) {
    const sheet = hooks.sheet();
    if (!sheet || !drawn || !('animate' in sheet) || still()) return;
    const from = sheet.getBoundingClientRect();
    const start = drawn;
    const copy = sheet.cloneNode(true) as HTMLElement;
    copy.dataset.landing = '';
    const paper = copy.firstElementChild as HTMLElement | null;
    document.body.append(copy);
    window.requestAnimationFrame(() => {
      const tab = target?.tab && all('[data-tab]').find((item) => item.dataset.tab === target.date);
      const row = tab ? null : rowOf(id);
      if (!tab && !row) return copy.remove();
      const rect = (tab || faceOf(row as HTMLElement)).getBoundingClientRect();
      const inset = !tab && !card ? 8 : 0;
      const run = tab
        ? copy.animate(
            [
              { transform: `translate(${start.x}px, ${start.y}px)`, opacity: 1 },
              {
                transform: `translate(${rect.left + rect.width / 2 - from.width / 2}px, ${rect.top + 20}px) scale(0.2)`,
                opacity: 0,
              },
            ],
            { duration: 180, easing: 'cubic-bezier(0.5, 0, 0.8, 0.4)' },
          )
        : copy.animate(
            [
              { transform: `translate(${start.x}px, ${start.y}px)` },
              { transform: `translate(${rect.left - inset}px, ${rect.top}px)` },
            ],
            { duration: 200, easing: EASE },
          );
      paper?.animate([{}, { rotate: '0deg', boxShadow: '0 0 0 transparent' }], {
        duration: 200,
        easing: EASE,
        fill: 'forwards',
      });
      if (row) row.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 184 });
      run.onfinish = run.oncancel = () => copy.remove();
    });
  }

  function end(dropped: boolean) {
    stop();
    if (!held) return;
    const last = held;
    held = null;
    // The click that ends a drag must not also open the row under the pointer.
    const swallow = (click: MouseEvent) => {
      click.preventDefault();
      click.stopPropagation();
    };
    window.addEventListener('click', swallow, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener('click', swallow, true), 0);
    settle(dropped ? last.target : null);
    if (dropped) hooks.drop(last);
    hooks.change(null);
  }
  function up(next: PointerEvent) {
    if (next.pointerId === pointerId) end(true);
  }
  function cancel(next: PointerEvent) {
    if (next.pointerId === pointerId) end(false);
  }
  function key(next: KeyboardEvent) {
    if (next.key !== 'Escape' || !held) return;
    next.preventDefault();
    next.stopPropagation();
    end(false);
  }

  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key, true);
  return { draw, stop };
}

/** Picking up an activity: by its handle on any device, or anywhere on the row with a mouse. */
export function useHeldActivity(actions: Omit<Hooks, 'sheet' | 'change'>) {
  const sheet = useRef<HTMLDivElement>(null);
  const session = useRef<ReturnType<typeof hold> | null>(null);
  const latest = useRef(actions);
  const [held, setHeld] = useState<Held | null>(null);
  useEffect(() => {
    latest.current = actions;
  });
  useEffect(() => () => session.current?.stop(), []);
  // The sheet changed shape: put it back under the pointer before it is painted.
  useLayoutEffect(() => session.current?.draw(), [held]);
  const grab = useCallback((event: ReactPointerEvent, id: string, byHandle: boolean) => {
    if (event.button > 0 || (!byHandle && event.pointerType !== 'mouse')) return;
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-row]');
    if (!row) return;
    session.current?.stop();
    session.current = hold(event, id, row, {
      sheet: () => sheet.current,
      change: setHeld,
      drop: (last) => latest.current.drop(last),
      opens: (date) => latest.current.opens(date),
      open: (date) => latest.current.open(date),
    });
  }, []);
  return { held, sheet, grab };
}

/**
 * Rows glide to their new places instead of jumping, when one is dragged between them, opened or
 * put back. The dragged row itself is left out: the sheet in the hand shows where it is.
 */
export function useReflow(root: RefObject<HTMLElement | null>, skip: string | null) {
  const spots = useRef<{ width: number; at: Map<string, { x: number; y: number; zone: string }> }>({
    width: 0,
    at: new Map(),
  });
  useLayoutEffect(() => {
    if (!root.current) return;
    const before = spots.current;
    const width = root.current.clientWidth;
    const at = new Map<string, { x: number; y: number; zone: string }>();
    const quiet = still() || before.width !== width;
    for (const row of root.current.querySelectorAll<HTMLElement>('[data-row]')) {
      const id = row.dataset.row ?? '';
      const spot = {
        x: row.offsetLeft,
        y: row.offsetTop,
        zone: row.parentElement?.dataset.zone ?? '',
      };
      at.set(id, spot);
      const old = before.at.get(id);
      if (quiet || id === skip || !old || old.zone !== spot.zone || !('animate' in row)) continue;
      if (old.x === spot.x && old.y === spot.y) continue;
      const running = row.getAnimations().filter((animation) => animation.id === 'nudge');
      const shift = running.length
        ? new DOMMatrixReadOnly(getComputedStyle(row).transform)
        : { m41: 0, m42: 0 };
      for (const animation of running) animation.cancel();
      const from = `translate(${old.x - spot.x + shift.m41}px, ${old.y - spot.y + shift.m42}px)`;
      row.animate([{ transform: from }, { transform: 'none' }], {
        id: 'nudge',
        duration: 200,
        easing: EASE,
      });
    }
    spots.current = { width, at };
  });
}
