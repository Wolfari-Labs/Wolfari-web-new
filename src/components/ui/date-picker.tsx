import { useState, type KeyboardEvent } from 'react';
import { Popover } from 'radix-ui';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Keyboard, X } from 'lucide-react';
import { CalendarDays } from '@/components/brand/icons';
import { addDays, holidayMap, monthGrid, toDay } from '@/features/trips/trip-calendar-model';
import { intlLocale } from '@/lib/format';
import { cn } from '@/lib/utils';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Reads "3/12/2026", "03-12-2026" or "2026-12-03"; null when it is not a real date. */
function parseTypedDate(text: string): string | null {
  const value = text.trim();
  let year: number, month: number, day: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  const local = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value);
  if (iso) [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (local) [day, month, year] = [Number(local[1]), Number(local[2]), Number(local[3])];
  else return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

const typed = (day: string) => (ISO.test(day) ? day.split('-').reverse().join('/') : '');
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

/**
 * A date box that opens a month calendar, with a keyboard button to type the date instead.
 * The value is a calendar day, YYYY-MM-DD, or '' when none is chosen.
 */
export function DatePicker({
  id,
  label,
  value,
  onChange,
  min,
  rangeStart,
  rangeEnd,
  placeholder,
  ...aria
}: {
  id?: string;
  /** The field's name, used in the keyboard button's label. */
  label: string;
  value: string;
  onChange: (day: string) => void;
  /** Days before this cannot be picked on the calendar. */
  min?: string;
  /** The other end of a range, so the days between are shaded. */
  rangeStart?: string;
  rangeEnd?: string;
  placeholder?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = intlLocale(i18n.language);
  const today = toDay(new Date());
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [badDraft, setBadDraft] = useState(false);
  const anchor = ISO.test(value) ? value : min && ISO.test(min) ? min : today;
  const [month, setMonth] = useState(() => anchor.slice(0, 7));
  const [focusDay, setFocusDay] = useState(anchor);

  const [year, monthIndex] = [Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1];
  const holidays = holidayMap(year);
  const title = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(asDate(`${month}-01`));
  const fullDate = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' });
  const shown = ISO.test(value)
    ? new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(asDate(value))
    : null;
  const field = label.toLocaleLowerCase(locale);

  function changeOpen(next: boolean) {
    if (next) {
      setMonth(anchor.slice(0, 7));
      setFocusDay(anchor);
    }
    setOpen(next);
  }

  function shiftMonth(by: number) {
    const date = new Date(Date.UTC(year, monthIndex + by, 1));
    setMonth(date.toISOString().slice(0, 7));
  }

  function pick(day: string) {
    onChange(day);
    setOpen(false);
  }

  function commitDraft() {
    if (draft === null) return;
    if (!draft.trim()) {
      onChange('');
      setDraft(null);
      setBadDraft(false);
      return;
    }
    const day = parseTypedDate(draft);
    setBadDraft(!day);
    if (day) {
      onChange(day);
      setDraft(null);
    }
  }

  /** Arrow keys walk the days, crossing into the next or previous month. */
  function moveFocus(event: KeyboardEvent<HTMLButtonElement>) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!step) return;
    event.preventDefault();
    const grid = event.currentTarget.closest('[role="grid"]');
    const next = addDays(focusDay, step);
    setFocusDay(next);
    setMonth(next.slice(0, 7));
    requestAnimationFrame(() =>
      grid?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus(),
    );
  }

  const boxClass =
    'flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-md border border-input bg-surface px-3.5 text-left text-base transition-colors focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none aria-invalid:border-danger';
  const weekdays = t('datePicker.weekdays').split(',');
  const tabbable = focusDay.startsWith(month) ? focusDay : `${month}-01`;

  return (
    <div className="flex min-w-0 gap-1.5">
      {typing ? (
        <div className="relative min-w-0 flex-1">
          <CalendarDays
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            placeholder={t('datePicker.typeHint')}
            value={draft ?? typed(value)}
            aria-describedby={aria['aria-describedby']}
            aria-invalid={aria['aria-invalid'] || badDraft || undefined}
            title={badDraft ? t('datePicker.invalid') : undefined}
            onChange={(event) => {
              setDraft(event.target.value);
              setBadDraft(false);
            }}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              commitDraft();
            }}
            className={cn(boxClass, 'pl-10 placeholder:text-muted-foreground/80')}
          />
        </div>
      ) : (
        <Popover.Root open={open} onOpenChange={changeOpen}>
          <Popover.Trigger
            id={id}
            aria-describedby={aria['aria-describedby']}
            aria-invalid={aria['aria-invalid']}
            className={cn(boxClass, 'flex-1 data-[state=open]:border-primary')}
          >
            <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className={cn('truncate', !shown && 'text-muted-foreground/80')}>
              {shown ?? placeholder ?? t('datePicker.placeholder')}
            </span>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              align="start"
              sideOffset={8}
              collisionPadding={12}
              aria-label={label}
              className="z-[60] w-[19rem] rounded-2xl border border-border bg-surface p-4 shadow-pop"
            >
              <div className="mb-3 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label={t('datePicker.previous')}
                  className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
                <p className="text-base font-bold first-letter:uppercase" aria-live="polite">
                  {title}
                </p>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label={t('datePicker.next')}
                  className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted"
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </button>
              </div>
              <div role="grid" aria-label={title}>
                <div role="row" className="grid grid-cols-7">
                  {weekdays.map((weekday, index) => (
                    <span
                      key={index}
                      role="columnheader"
                      className="grid h-8 place-items-center text-xs font-semibold text-muted-foreground"
                    >
                      {weekday}
                    </span>
                  ))}
                </div>
                {monthGrid(year, monthIndex).map((week, row) => (
                  <div key={row} role="row" className="grid grid-cols-7">
                    {week.map((day, column) => {
                      if (!day) return <span key={column} role="gridcell" />;
                      const holiday = holidays.get(day);
                      const disabled = Boolean(min && ISO.test(min) && day < min);
                      const selected = day === value;
                      const inRange =
                        !selected &&
                        rangeStart !== undefined &&
                        rangeEnd !== undefined &&
                        ISO.test(rangeStart) &&
                        ISO.test(rangeEnd) &&
                        day > rangeStart &&
                        day < rangeEnd;
                      const edge = !selected && (day === rangeStart || day === rangeEnd);
                      const name = [
                        fullDate.format(asDate(day)),
                        holiday && t(`dashboard.calendar.holidays.${holiday.id}`),
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <span key={day} role="gridcell" className="grid place-items-center py-0.5">
                          <button
                            type="button"
                            data-day={day}
                            disabled={disabled}
                            tabIndex={day === tabbable ? 0 : -1}
                            aria-label={name}
                            aria-pressed={selected}
                            title={holiday ? name : undefined}
                            onClick={() => pick(day)}
                            onFocus={() => setFocusDay(day)}
                            onKeyDown={moveFocus}
                            className={cn(
                              'relative grid size-10 place-items-center rounded-lg text-sm font-medium transition-colors hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-35',
                              holiday && 'text-danger',
                              inRange &&
                                'rounded-none bg-primary-soft text-primary-soft-foreground',
                              edge && 'bg-primary-soft font-bold text-primary-soft-foreground',
                              day === today &&
                                !selected &&
                                'font-bold ring-1 ring-border ring-inset',
                              selected && 'bg-ink font-bold text-surface hover:bg-ink',
                            )}
                          >
                            {Number(day.slice(8))}
                            {holiday && !selected && (
                              <span
                                className="absolute bottom-1 size-1 rounded-full bg-danger"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between">
                <button
                  type="button"
                  disabled={Boolean(min && today < min)}
                  onClick={() => pick(today)}
                  className="rounded-md px-2 py-1.5 text-sm font-semibold text-primary hover:bg-primary-soft disabled:opacity-40"
                >
                  {t('datePicker.today')}
                </button>
                <Popover.Close
                  aria-label={t('common.close')}
                  className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-surface-muted"
                >
                  <X className="size-4" aria-hidden="true" />
                </Popover.Close>
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
      <button
        type="button"
        onClick={() => {
          setTyping(!typing);
          setDraft(null);
          setBadDraft(false);
        }}
        aria-label={
          typing ? t('datePicker.useCalendar', { field }) : t('datePicker.useKeyboard', { field })
        }
        title={
          typing ? t('datePicker.useCalendar', { field }) : t('datePicker.useKeyboard', { field })
        }
        className="grid size-11 shrink-0 place-items-center rounded-md border border-input bg-surface-muted text-muted-foreground transition-colors hover:text-foreground"
      >
        {typing ? (
          <CalendarDays className="size-4" aria-hidden="true" />
        ) : (
          <Keyboard className="size-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
