import { useState } from 'react';
import { Popover } from 'radix-ui';
import { useTranslation } from 'react-i18next';
import { Keyboard, X } from 'lucide-react';
import { CalendarDays } from '@/components/brand/icons';
import { toDay } from '@/features/trips/trip-calendar-model';
import { intlLocale } from '@/lib/format';
import { cn } from '@/lib/utils';
import { MonthCalendar } from './month-calendar';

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
  'aria-required'?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const locale = intlLocale(i18n.language);
  const today = toDay(new Date());
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [badDraft, setBadDraft] = useState(false);
  const anchor = ISO.test(value) ? value : min && ISO.test(min) ? min : today;
  const shown = ISO.test(value)
    ? new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(asDate(value))
    : null;
  const field = label.toLocaleLowerCase(locale);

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

  const boxClass =
    'flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-md border border-input bg-surface px-3.5 text-left text-base transition-colors focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/25 focus-visible:outline-none aria-invalid:border-danger';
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
            aria-required={aria['aria-required']}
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
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger
            id={id}
            aria-required={aria['aria-required']}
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
              <MonthCalendar
                value={value}
                start={anchor}
                onPick={pick}
                min={min}
                rangeStart={rangeStart}
                rangeEnd={rangeEnd}
              />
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
