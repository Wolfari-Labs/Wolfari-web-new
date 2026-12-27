import {
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type Ref,
} from 'react';
import { Popover } from 'radix-ui';
import { useTranslation } from 'react-i18next';
import { Clock } from 'lucide-react';
import { clockOf, minutesOf, readClock, skyTone } from '@/lib/clock';
import { cn } from '@/lib/utils';
import { inputClass } from './input-class';
import styles from './time-picker.module.css';

const ROW = 44;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const MINUTES = Array.from({ length: 12 }, (_, step) => step * 5);
const GLIDE_MS = 200;
/** A wheel has stopped once it has not moved for this long. */
const REST_MS = 110;
const DAWN = 315;
const DUSK = 1125;

const two = (value: number) => String(value).padStart(2, '0');
const limit = (value: number) => Math.min(1, Math.max(0, value));
const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const rowAt = (reel: HTMLElement) => Math.round(reel.scrollTop / ROW);

/** Rows turn away and fade the further they are from the middle. */
function shade(reel: HTMLElement) {
  const at = reel.scrollTop / ROW;
  [...reel.children].forEach((row, index) => {
    if (!(row instanceof HTMLElement)) return;
    const away = index - at;
    const far = Math.min(Math.abs(away), 3);
    row.style.transform = `perspective(420px) rotateX(${(-away * 17).toFixed(1)}deg) scale(${(1 - far * 0.17).toFixed(3)})`;
    row.style.opacity = Math.max(0, 1 - far * 0.42).toFixed(3);
  });
}

interface Turning {
  /** The number a wheel being turned by hand is passing; null when it is at rest. */
  passing: () => number | null;
}

/** One wheel of numbers: scroll, drag, press a number or use the arrow keys. */
function Reel({
  label,
  values,
  value,
  onPick,
  ref,
}: {
  label: string;
  values: number[];
  value: number;
  onPick: (value: number) => void;
  ref: Ref<Turning>;
}) {
  const id = useId();
  const reel = useRef<HTMLDivElement>(null);
  const latest = useRef({ values, value, onPick });
  const hand = useRef({
    turning: false,
    touching: false,
    drag: null as { y: number; top: number; far: boolean } | null,
    /** The click that ends a drag is not a press on a number. */
    dragged: false,
    rest: 0,
    /** Set while the wheel glides on its own. */
    frame: 0,
  });
  const index = values.indexOf(value);

  function glide(to: number) {
    const element = reel.current;
    if (!element) return;
    cancelAnimationFrame(hand.current.frame);
    const from = element.scrollTop;
    const arrive = () => {
      hand.current.frame = 0;
      element.scrollTop = to;
      delete element.dataset.free;
      shade(element);
    };
    if (still() || Math.abs(from - to) <= 1) return arrive();
    element.dataset.free = '';
    const began = performance.now();
    const step = (now: number) => {
      const share = limit((now - began) / GLIDE_MS);
      if (share === 1) return arrive();
      element.scrollTop = from + (to - from) * (1 - (1 - share) ** 3);
      hand.current.frame = requestAnimationFrame(step);
    };
    hand.current.frame = requestAnimationFrame(step);
  }

  // Follow the chosen time. A row that comes or goes (an odd minute) must not move the numbers.
  const placed = useRef<number[] | null>(null);
  useLayoutEffect(() => {
    latest.current = { values, value, onPick };
  });
  useLayoutEffect(() => {
    const element = reel.current;
    if (!element) return;
    const before = placed.current;
    placed.current = values;
    hand.current.turning = false;
    if (!before) element.scrollTop = index * ROW;
    else if (before !== values && before.includes(value))
      element.scrollTop += (index - before.indexOf(value)) * ROW;
    shade(element);
    glide(index * ROW);
  }, [index, value, values]);
  useLayoutEffect(() => {
    const held = hand.current;
    return () => {
      clearTimeout(held.rest);
      cancelAnimationFrame(held.frame);
    };
  }, []);

  function choose(row: number) {
    const now = latest.current;
    const next = now.values[Math.min(now.values.length - 1, Math.max(0, row))];
    clearTimeout(hand.current.rest);
    hand.current.turning = false;
    if (next === undefined || next === now.value) glide(now.values.indexOf(now.value) * ROW);
    else now.onPick(next);
  }
  /** Only a wheel moved by hand picks a time; one that follows the typing does not. */
  function turn() {
    const held = hand.current;
    cancelAnimationFrame(held.frame);
    held.frame = 0;
    if (!held.drag && reel.current) delete reel.current.dataset.free;
    held.turning = true;
    waitForRest();
  }
  function waitForRest() {
    const held = hand.current;
    clearTimeout(held.rest);
    held.rest = window.setTimeout(() => {
      if (!held.touching && !held.drag && reel.current) choose(rowAt(reel.current));
    }, REST_MS);
  }

  useImperativeHandle(ref, () => ({
    passing: () =>
      hand.current.turning && reel.current ? (values[rowAt(reel.current)] ?? null) : null,
  }));

  function drag(event: PointerEvent<HTMLDivElement>) {
    const held = hand.current.drag;
    if (!held) return;
    const moved = event.clientY - held.y;
    if (!held.far) {
      if (Math.abs(moved) <= 4) return;
      held.far = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      turn();
      event.currentTarget.dataset.free = '';
    }
    event.currentTarget.scrollTop = held.top - moved;
  }
  function release() {
    const held = hand.current;
    held.dragged = held.drag?.far ?? false;
    held.drag = null;
    if (held.dragged && reel.current) choose(rowAt(reel.current));
  }
  function press(event: MouseEvent<HTMLDivElement>) {
    const { dragged } = hand.current;
    hand.current.dragged = false;
    const row = event.target instanceof Element && event.target.closest('[role="option"]');
    if (!dragged && row) choose([...event.currentTarget.children].indexOf(row));
  }
  function move(event: KeyboardEvent<HTMLDivElement>) {
    const to = {
      ArrowUp: index - 1,
      ArrowDown: index + 1,
      Home: 0,
      End: values.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    choose(to);
  }

  return (
    <div
      ref={reel}
      role="listbox"
      tabIndex={0}
      aria-label={label}
      aria-activedescendant={`${id}-${value}`}
      className={styles.reel}
      onScroll={(event) => {
        shade(event.currentTarget);
        // On a busy page the wheel may start to move well after the hand did.
        if (!hand.current.frame && rowAt(event.currentTarget) !== index)
          hand.current.turning = true;
        if (hand.current.turning) waitForRest();
      }}
      onWheel={turn}
      onTouchStart={() => {
        hand.current.touching = true;
        turn();
      }}
      onTouchEnd={() => {
        hand.current.touching = false;
        waitForRest();
      }}
      onTouchCancel={() => {
        hand.current.touching = false;
        waitForRest();
      }}
      onPointerDown={(event) => {
        if (event.pointerType !== 'mouse' || event.button !== 0) return;
        hand.current.dragged = false;
        hand.current.drag = { y: event.clientY, top: event.currentTarget.scrollTop, far: false };
      }}
      onPointerMove={drag}
      onPointerUp={release}
      onPointerCancel={release}
      onClick={press}
      onKeyDown={move}
    >
      {values.map((item) => (
        <div
          key={item}
          id={`${id}-${item}`}
          role="option"
          aria-selected={item === value}
          className={styles.row}
        >
          {two(item)}
        </div>
      ))}
    </div>
  );
}

/** The hour and minute wheels, with the sun or the moon crossing the sky behind them. */
function Wheels({
  value,
  onChange,
  ref,
}: {
  value: string;
  onChange: (clock: string) => void;
  ref: Ref<{ passing: () => string }>;
}) {
  const { t } = useTranslation();
  const hour = Math.floor(minutesOf(value) / 60);
  const minute = minutesOf(value) % 60;
  // Every fifth minute, and the exact one when the time was typed or saved in between.
  const minutes = useMemo(
    () =>
      MINUTES.includes(minute) ? MINUTES : [...MINUTES, minute].sort((one, other) => one - other),
    [minute],
  );
  const sky = useRef<HTMLDivElement>(null);
  const orb = useRef<SVGSVGElement>(null);
  const stars = useRef<SVGSVGElement>(null);
  const hourReel = useRef<Turning>(null);
  const minuteReel = useRef<Turning>(null);

  useImperativeHandle(ref, () => ({
    passing: () =>
      clockOf(
        (hourReel.current?.passing() ?? hour) * 60 + (minuteReel.current?.passing() ?? minute),
      ),
  }));

  function paint() {
    const element = sky.current;
    if (!element || !orb.current || !stars.current) return;
    const [hours = 0, past = 0] = [...element.querySelectorAll('[role="listbox"]')].map(
      (reel) => reel.scrollTop / ROW,
    );
    const low = minutes[Math.floor(past)] ?? minute;
    const high = minutes[Math.ceil(past)] ?? low;
    const now = hours * 60 + low + (high - low) * (past % 1);
    const day = now > DAWN && now < DUSK;
    const share = day
      ? (now - DAWN) / (DUSK - DAWN)
      : ((now < 720 ? now + 1440 : now) - DUSK) / (1440 - DUSK + DAWN);
    element.style.background = `linear-gradient(${[-150, -75, 0, 75, 150].map((away) => skyTone(now + away)).join(', ')})`;
    element.toggleAttribute('data-night', !day);
    orb.current.style.transform = `translate(${((element.offsetWidth - 36) * share - 6).toFixed(1)}px, ${(52 - 46 * Math.sin(Math.PI * limit(share))).toFixed(1)}px)`;
    orb.current.style.opacity = limit(Math.min(share, 1 - share) * 9).toFixed(2);
    stars.current.style.opacity = limit(Math.max(330 - now, now - 1130) / 60).toFixed(2);
  }
  useLayoutEffect(paint);

  return (
    <div ref={sky} className={styles.sky} onScrollCapture={paint}>
      <svg
        ref={stars}
        viewBox="0 0 220 264"
        preserveAspectRatio="none"
        fill="#fff"
        aria-hidden="true"
        className={styles.stars}
      >
        <circle cx="26" cy="46" r="1.8" />
        <circle cx="70" cy="18" r="1.4" />
        <circle cx="110" cy="62" r="1.5" />
        <circle cx="196" cy="30" r="1.7" />
        <circle cx="110" cy="236" r="1.6" />
        <circle cx="14" cy="206" r="1.4" />
        <circle cx="206" cy="222" r="1.5" />
      </svg>
      <svg
        ref={orb}
        viewBox="0 0 56 56"
        width="48"
        height="48"
        aria-hidden="true"
        className={styles.orb}
      >
        <g className={styles.sun}>
          <circle cx="28" cy="28" r="26" fill="#fff" opacity=".45" />
          <circle cx="28" cy="28" r="17" fill="#f9c65b" />
        </g>
        <path
          d="M37 34A15 15 0 1 1 24 12a12 12 0 0 0 13 22z"
          fill="#fff"
          opacity=".95"
          className={styles.moon}
        />
      </svg>
      <div className={styles.band} />
      <Reel
        ref={hourReel}
        label={t('timePicker.hour')}
        values={HOURS}
        value={hour}
        onPick={(next) => onChange(clockOf(next * 60 + minute))}
      />
      <span className={styles.colon} aria-hidden="true">
        :
      </span>
      <Reel
        ref={minuteReel}
        label={t('timePicker.minute')}
        values={minutes}
        value={minute}
        onPick={(next) => onChange(clockOf(hour * 60 + next))}
      />
    </div>
  );
}

function partOfDay(minutes: number) {
  if (minutes < 300) return 'timePicker.night';
  if (minutes < 660) return 'timePicker.morning';
  if (minutes < 780) return 'timePicker.noon';
  return minutes < 1080 ? 'timePicker.afternoon' : 'timePicker.evening';
}

/**
 * A 24-hour time box: type the time ("9h30", "930") or turn the wheels that open under it.
 * The value is "HH:mm", or '' when none is chosen. Wrap it in a label, or pass an `id`.
 */
export function TimePicker({
  value,
  onChange,
  suggest = '09:00',
  onDone,
  note,
  warn = false,
  clearable = true,
  className = inputClass,
  ref,
  ...input
}: {
  id?: string;
  value: string;
  onChange: (clock: string) => void;
  /** Where the wheels stand while no time is chosen. */
  suggest?: string;
  /** After "Done", with the time chosen, e.g. to go on to the end time. The box keeps the focus otherwise. */
  onDone?: (clock: string) => void;
  /** A line under the wheels in place of the part of the day; `warn` makes it stand out. */
  note?: string;
  warn?: boolean;
  /** Offers to remove the time. */
  clearable?: boolean;
  /** Styles the box itself. */
  className?: string;
  ref?: Ref<HTMLInputElement>;
  disabled?: boolean;
  required?: boolean;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}) {
  const { t } = useTranslation();
  const popId = useId();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const [touch, setTouch] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const wheels = useRef<{ passing: () => string }>(null);
  /** The next focus is not the user arriving, so it does not open the wheels. */
  const quiet = useRef(false);
  useImperativeHandle(ref, () => box.current as HTMLInputElement);
  const shown = value || suggest;

  function back() {
    quiet.current = true;
    box.current?.focus({ preventScroll: true });
    quiet.current = false;
  }
  function pick(clock: string) {
    setTyped(null);
    if (clock !== value) onChange(clock);
  }
  function clear() {
    pick('');
    setOpen(false);
    back();
  }
  function done() {
    if (typed !== null && !typed.trim()) return clear();
    const clock = wheels.current?.passing() ?? shown;
    pick(clock);
    setOpen(false);
    if (onDone) onDone(clock);
    else back();
  }

  function type(text: string) {
    setTyped(text);
    setOpen(true);
    const clock = readClock(text);
    if (clock && clock !== value) onChange(clock);
  }
  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && open) {
      event.preventDefault();
      return done();
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    if (!open) return setOpen(true);
    if (!value) return pick(shown);
    const step = event.shiftKey ? 60 : 5;
    const now = minutesOf(value);
    // An odd minute goes to the next fifth one first.
    const from = event.shiftKey ? now : now - (now % 5);
    pick(clockOf(event.key === 'ArrowUp' ? from + step : from === now ? now - step : from));
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Anchor asChild>
        <span className="relative block">
          <input
            {...input}
            ref={box}
            role="combobox"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls={open ? popId : undefined}
            // On a phone the wheels take the place of the on-screen keyboard.
            inputMode={touch ? 'none' : 'numeric'}
            autoComplete="off"
            maxLength={5}
            placeholder="--:--"
            value={typed ?? value}
            onChange={(event) => type(event.target.value)}
            onPointerDown={(event) => setTouch(event.pointerType === 'touch')}
            onClick={() => setOpen(true)}
            onFocus={() => {
              if (!quiet.current) setOpen(true);
              quiet.current = false;
            }}
            onBlur={(event) => {
              if (typed !== null && !typed.trim() && value) onChange('');
              setTyped(null);
              // The whole window lost the focus: coming back must not open the wheels.
              quiet.current = document.activeElement === event.currentTarget;
            }}
            onKeyDown={keys}
            className={cn(
              className,
              'pr-9 tabular-nums',
              open && 'border-primary ring-3 ring-ring/25',
            )}
          />
          <Clock
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground transition-colors',
              open && 'text-primary',
              input.disabled && 'opacity-50',
            )}
          />
        </span>
      </Popover.Anchor>
      <Popover.Portal>
        <Popover.Content
          id={popId}
          align="start"
          sideOffset={6}
          collisionPadding={12}
          aria-label={t('timePicker.label')}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          onEscapeKeyDown={back}
          onInteractOutside={(event) => {
            if (event.target instanceof Node && box.current?.parentElement?.contains(event.target))
              event.preventDefault();
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !(event.target instanceof HTMLDivElement)) return;
            event.preventDefault();
            done();
          }}
          className={cn(
            styles.pop,
            'z-[60] w-[252px] rounded-[20px] border border-border bg-surface p-4 shadow-pop',
          )}
        >
          <Wheels ref={wheels} value={shown} onChange={pick} />
          <p
            className={cn(
              'mt-2.5 h-5 truncate text-center text-[13px] leading-5',
              warn ? 'font-semibold text-warning' : 'text-muted-foreground',
            )}
          >
            {note ?? t(partOfDay(minutesOf(shown)))}
          </p>
          <div className="mt-1.5 flex justify-end">
            {clearable && (
              <button
                type="button"
                onClick={clear}
                className="mr-auto -ml-3 min-h-10 rounded-xl px-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-surface-muted"
              >
                {t('timePicker.clear')}
              </button>
            )}
            <button
              type="button"
              onClick={done}
              className="min-h-10 rounded-xl bg-primary-soft px-4 text-sm font-semibold text-primary-soft-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
            >
              {t('timePicker.done')}
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
