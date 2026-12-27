import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarRange } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatPlanDay, longDay } from '../format';
import styles from './day-view.module.css';

/** The day an activity is being held over; `opens` when staying there opens that day. */
export interface DayAim {
  date: string | null;
  opens: boolean;
}

/** The trip's days as round dates, the whole trip, and the options menu. */
export function DayBar({
  dates,
  selected,
  all,
  clashes,
  aim,
  onDay,
  onAll,
  menu,
}: {
  dates: string[];
  /** null while the whole trip or the list of places is open. */
  selected: string | null;
  all: boolean;
  /** How many times do not fit, by day. */
  clashes: Map<string, number>;
  aim: DayAim | null;
  onDay: (date: string) => void;
  onAll: () => void;
  menu?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const strip = useRef<HTMLDivElement>(null);
  const index = selected ? dates.indexOf(selected) : -1;
  // The circle fades where it was when no day is picked, instead of sliding home first.
  const [at, setAt] = useState(Math.max(0, index));
  if (index >= 0 && index !== at) setAt(index);
  // A long trip scrolls sideways: keep the picked day in view without moving the page.
  useEffect(() => {
    const row = strip.current;
    const day = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !day) return;
    const left = day.offsetLeft - (row.clientWidth - day.offsetWidth) / 2;
    if (row.scrollWidth > row.clientWidth) row.scrollTo?.({ left, behavior: 'smooth' });
  }, [index]);
  return (
    <div className={styles.bar}>
      <div
        ref={strip}
        role="group"
        aria-label={t('dayView.bar.label')}
        className={styles.days}
        style={{ '--at': at } as CSSProperties}
      >
        <span
          className={styles.glide}
          style={index < 0 ? { opacity: 0 } : undefined}
          aria-hidden="true"
        />
        {dates.map((date) => {
          const count = clashes.get(date) ?? 0;
          const name = longDay(date, i18n.language);
          return (
            <button
              key={date}
              type="button"
              data-tab={date}
              data-aim={aim?.date === date ? (aim.opens ? 'wait' : 'on') : undefined}
              aria-pressed={date === selected}
              aria-label={count ? `${name}, ${t('dayView.bar.clashes', { count })}` : name}
              onClick={() => onDay(date)}
              className={styles.day}
            >
              <span className={styles.weekday}>
                {formatPlanDay(date, i18n.language, {
                  weekday: i18n.language === 'vi' ? 'narrow' : 'short',
                })}
              </span>
              <span className={styles.date}>
                {Number(date.slice(8))}
                {count > 0 && <span className={styles.dot} />}
              </span>
            </button>
          );
        })}
      </div>
      <button type="button" aria-pressed={all} onClick={onAll} className={styles.whole}>
        <CalendarRange className="size-5" aria-hidden="true" />
        {t('dayView.bar.all')}
      </button>
      {menu && <div className={cn(styles.quiet, 'mb-0.5')}>{menu}</div>}
    </div>
  );
}
