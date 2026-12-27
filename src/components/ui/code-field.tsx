import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ClipboardList } from 'lucide-react';
import type { CodeKind } from '@/lib/code-entry';
import { cn } from '@/lib/utils';
import styles from './code-field.module.css';

/** What is wrong with the code. A new object each time, so the cells shake again. */
export interface CodeFault {
  text: string;
  /** The cell to go back to; the first one if left out. */
  at?: number;
}

/** The cells turn like a departures board while the code is being looked up. */
export interface CodeSpin {
  /** No answer yet: keep turning. */
  waiting: boolean;
  /** The last cell has stopped. */
  onEnd: () => void;
}

const BEAT_MS = 63;
const WARM_UP_MS = 260;
const SETTLE_MS = 60;
const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ0123456789';
const DIGITS = '0123456789';

const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const touch = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;

/** The code with its first `fixed` characters stopped and the rest still turning. */
function shuffle(code: string, fixed: number, beat: number, letters: boolean) {
  const signs = letters ? LETTERS : DIGITS;
  return [...code]
    .map((char, index) =>
      index < fixed
        ? char
        : signs.charAt((char.charCodeAt(0) * 7 + beat * 5 + index * 11) % signs.length),
    )
    .join('');
}

/**
 * A short code, one character per cell. The cells are only drawn: one real input lies over them, so
 * the phone keyboard, the code offered from a message, password managers and screen readers all see
 * an ordinary text field.
 */
export function CodeField({
  label,
  kind,
  value,
  onChange,
  fault = null,
  hint,
  spin,
  done = false,
  ready = false,
  className,
}: {
  label: string;
  kind: CodeKind;
  value: string;
  onChange: (value: string) => void;
  fault?: CodeFault | null;
  hint?: string;
  spin?: CodeSpin;
  /** The code was right: the cells turn green one after another. */
  done?: boolean;
  /** Typing can start at once: the cursor is in the first cell when the field appears. */
  ready?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const board = useRef<HTMLDivElement>(null);
  /** Where the cursor goes once the new value is on the page. */
  const next = useRef<number | null>(null);
  const [focused, setFocused] = useState(false);
  const [[from, to], setRange] = useState<[number, number]>([value.length, value.length]);
  const [mix, setMix] = useState<{ text: string; beat: number } | null>(null);
  /** About the last paste; the next problem found with the code replaces it. */
  const [note, setNote] = useState<{ text: string; good: boolean; fault: CodeFault | null }>();
  const { length, split } = kind;
  const spinning = spin !== undefined;
  const locked = spinning || done;

  // A cell that has a character is selected as a whole, so typing replaces it.
  function place(at: number) {
    const element = input.current;
    if (!element) return;
    const start = Math.min(Math.max(at, 0), element.value.length);
    const end = Math.min(start + 1, element.value.length);
    element.setSelectionRange(start, end);
    setRange([start, end]);
  }

  function fill(text: string, at: number) {
    next.current = at;
    setRange([at, Math.min(at + 1, text.length)]);
    setNote(undefined);
    onChange(text);
  }

  useLayoutEffect(() => {
    const at = next.current;
    next.current = null;
    if (at === null || document.activeElement !== input.current) return;
    input.current?.setSelectionRange(at, Math.min(at + 1, value.length));
  });

  /** The frame goes where the cursor really is. */
  function follow() {
    const { selectionStart, selectionEnd } = input.current ?? {};
    if (typeof selectionStart !== 'number' || typeof selectionEnd !== 'number') return;
    if (selectionStart !== from || selectionEnd !== to) setRange([selectionStart, selectionEnd]);
  }
  // React's onSelect misses a cursor that was moved by code.
  const moved = useEffectEvent(follow);
  useEffect(() => {
    if (!focused) return;
    const listen = () => moved();
    document.addEventListener('selectionchange', listen);
    return () => document.removeEventListener('selectionchange', listen);
  }, [focused]);

  function type(event: ChangeEvent<HTMLInputElement>) {
    const { value: raw, selectionStart } = event.target;
    const { data } = event.nativeEvent as InputEvent;
    if (data && !kind.clean(data)) {
      // Not part of any code: the character it was typed over stays.
      next.current = from;
      setRange([from, to]);
      return;
    }
    const text = kind.clean(raw).slice(0, length);
    fill(text, Math.min(kind.clean(raw.slice(0, selectionStart ?? raw.length)).length, length));
  }

  function press(event: KeyboardEvent<HTMLInputElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || locked) return;
    const many = to - from > 1;
    const steps: Record<string, number> = {
      ArrowLeft: many ? from : from - 1,
      ArrowRight: many ? to : from + 1,
      Home: 0,
      End: value.length,
    };
    const step = steps[event.key];
    if (step !== undefined) {
      event.preventDefault();
      place(step);
    } else if (event.key === 'Backspace' && !many && from < value.length) {
      event.preventDefault();
      fill(value.slice(0, from) + value.slice(from + 1), Math.max(0, from - 1));
    }
  }

  function tap(event: MouseEvent<HTMLInputElement>) {
    const cells = [...(board.current?.querySelectorAll('[data-cell]') ?? [])];
    // A double click selects the whole code; leave that alone.
    if (locked || to - from > 1 || !cells[0]?.getBoundingClientRect().width) return;
    const at = cells.findIndex((cell) => event.clientX <= cell.getBoundingClientRect().right + 4);
    place(at < 0 ? length - 1 : at);
  }

  /** Fill in the code found in a pasted text. */
  function take(text: string) {
    const code = kind.find(text);
    if (!code) return false;
    fill(code, code.length);
    setNote({ text: t('codeEntry.done'), good: true, fault: null });
    return true;
  }

  function drop(event: ClipboardEvent<HTMLInputElement>) {
    if (locked) return;
    const text = event.clipboardData.getData('text');
    if (take(text)) event.preventDefault();
    else if (text.trim().length > length + 1) {
      event.preventDefault();
      setNote({ text: t('codeEntry.missing', { length }), good: false, fault });
    }
  }

  async function paste() {
    let text: string | null = null;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      // Blocked, or the browser cannot read the clipboard: say how to paste by hand.
    }
    if (text && take(text)) {
      input.current?.form?.querySelector<HTMLElement>('[type=submit]')?.focus();
      return;
    }
    const key = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl';
    setNote({
      text:
        text === null
          ? touch()
            ? t('codeEntry.hold')
            : t('codeEntry.keys', { key })
          : t('codeEntry.missing', { length }),
      good: false,
      fault,
    });
    input.current?.focus();
    place(value.length);
  }

  // Not on a touch screen, where the keyboard would cover the page before anyone asked for it.
  const start = useEffectEvent(() => {
    if (ready && !touch()) input.current?.focus({ preventScroll: true });
  });
  useEffect(() => start(), []);

  useEffect(() => {
    const element = input.current;
    if (!fault || !element) return;
    element.focus();
    const at = Math.min(fault.at ?? 0, element.value.length);
    element.setSelectionRange(at, Math.min(at + 1, element.value.length));
    if (still() || typeof board.current?.animate !== 'function') return;
    board.current.animate(
      [0, -9, 8, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 360 },
    );
  }, [fault]);

  const turn = useEffectEvent((ms: number, freed: number, now: number) => {
    const fixed = freed ? Math.floor((now - freed) / SETTLE_MS) : 0;
    const beat = Math.floor(ms / BEAT_MS);
    setMix({ text: shuffle(value, fixed, beat, kind.letters), beat });
    return fixed >= value.length;
  });
  const waiting = useEffectEvent(() => spin?.waiting ?? false);
  const settled = useEffectEvent(() => spin?.onEnd());
  useEffect(() => {
    if (!spinning) return;
    const quiet = still();
    const began = performance.now();
    let freed = 0;
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (!freed && !waiting() && (quiet || now - began >= WARM_UP_MS)) freed = now;
      if (quiet ? !freed : !turn(now - began, freed, now)) return;
      window.clearInterval(timer);
      setMix(null);
      settled();
    }, BEAT_MS);
    return () => window.clearInterval(timer);
  }, [spinning]);

  const shown = mix?.text ?? value;
  const many = to - from > 1;
  const spot = Math.min(from, length - 1);
  const about = note && note.fault === fault ? note : undefined;
  const wrong = fault !== null && !about && !locked;
  const message = about?.text ?? fault?.text ?? hint;
  const pasted = about?.good ?? false;

  return (
    <div className={cn('grid gap-1.5', className)}>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="font-bold text-ink">
          {label}
        </label>
        <button
          type="button"
          disabled={locked}
          onClick={() => void paste()}
          className="-mr-3 inline-flex min-h-11 items-center rounded-full px-3 text-[15px] font-bold text-primary transition-colors hover:bg-primary-soft disabled:opacity-55"
        >
          <span className={styles.swap} data-second={pasted || undefined}>
            <span aria-hidden={pasted}>
              <ClipboardList className="size-[17px]" aria-hidden="true" />
              {t('codeEntry.paste')}
            </span>
            <span aria-hidden={!pasted}>
              <Check className="size-[17px]" strokeWidth={2.6} aria-hidden="true" />
              {t('codeEntry.pasted')}
            </span>
          </span>
        </button>
      </div>
      <div ref={board} className={styles.board}>
        <div
          aria-hidden="true"
          className={cn(
            styles.row,
            wrong && styles.wrong,
            done && styles.right,
            !kind.letters && styles.tinted,
          )}
          style={
            {
              '--n': length,
              '--gaps': split ? length : length - 1,
              gridTemplateColumns: split
                ? `repeat(${split}, minmax(0, 1fr)) var(--dash) repeat(${length - split}, minmax(0, 1fr))`
                : undefined,
            } as CSSProperties
          }
          data-split={split ? '' : undefined}
          data-pasted={pasted || undefined}
        >
          {Array.from({ length }, (_, index) => {
            const char = shown[index] ?? '';
            return (
              <span
                key={index}
                data-cell=""
                className={cn(
                  styles.cell,
                  char && styles.full,
                  mix && styles.spin,
                  focused && !locked && index === spot && !many && styles.on,
                  focused && !locked && many && index >= from && index < to && styles.picked,
                )}
                // The dash has a column of its own.
                style={
                  {
                    '--i': index,
                    gridColumn: split && index >= split ? index + 2 : index + 1,
                  } as CSSProperties
                }
              >
                <b key={mix ? mix.beat : char}>{char}</b>
              </span>
            );
          })}
          {split && <i className={styles.dash} style={{ gridColumn: split + 1 }} />}
          <i
            className={cn(styles.ring, focused && !locked && !many && styles.seen)}
            style={{ '--at': spot, '--past': split && spot >= split ? 1 : 0 } as CSSProperties}
          />
          {done && (
            <svg viewBox="0 0 48 48" className={styles.plane}>
              <path d="M39 22.3c2 0 3.6.8 3.6 1.7s-1.6 1.7-3.6 1.7H29.2l-7.6 10.6h-3.9l3.6-10.6h-6.6l-3 3.8H8.4l1.8-5.5-1.8-5.5h3.3l3 3.8h6.6l-3.6-10.6h3.9l7.6 10.6z" />
            </svg>
          )}
        </div>
        <input
          ref={input}
          id={id}
          className={styles.input}
          type="text"
          value={value}
          readOnly={locked}
          inputMode={kind.letters ? 'text' : 'numeric'}
          autoComplete={kind.letters ? 'off' : 'one-time-code'}
          autoCapitalize={kind.letters ? 'characters' : 'none'}
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={wrong || undefined}
          aria-describedby={message ? `${id}-say` : undefined}
          onChange={type}
          onKeyDown={press}
          onPaste={drop}
          onClick={tap}
          onSelect={follow}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
      </div>
      {message && (
        <p
          // A new element for each message, so screen readers read it out.
          key={message}
          id={`${id}-say`}
          role={wrong ? 'alert' : about ? 'status' : undefined}
          className={cn(
            'mt-1.5 text-[15px] leading-relaxed text-muted-foreground motion-safe:animate-fade-in',
            wrong && 'font-semibold text-danger',
            pasted && 'font-semibold text-primary',
          )}
        >
          {message}
        </p>
      )}
    </div>
  );
}
