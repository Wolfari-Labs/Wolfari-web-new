import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { Skeleton } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { RowState } from '../overview-model';
import styles from './trip-overview.module.css';

/** The one card shape of the overview: a name, at most one thing beside it, then its content. */
export function OverviewCard({
  title,
  label,
  aside,
  children,
  className,
}: {
  title: ReactNode;
  /** The card's name when the title is more than plain text. */
  label?: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={label ?? (typeof title === 'string' ? title : undefined)}
      className={cn(styles.card, className)}
    >
      <div className={styles.head}>
        <h3>{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function ItineraryLink() {
  const { t } = useTranslation();
  return (
    <Link to="../itinerary" relative="path" className={styles.link}>
      {t('overview.day.open')}
      <ChevronRight aria-hidden="true" />
    </Link>
  );
}

/** One section in one row, opening that section: its number, and your own part underneath. */
export function SectionRow({
  to,
  icon: Icon,
  name,
  state = 'ready',
  meaning,
  value,
  none,
  progress,
  note,
  owed = false,
}: {
  to: string;
  icon: LucideIcon;
  name: string;
  state?: RowState;
  /** What the number stands for, read out but not shown: the row's name already implies it. */
  meaning?: string;
  value?: string;
  /** Shown quietly instead of a number when the section is still empty. */
  none?: string;
  progress?: { done: number; total: number };
  note?: ReactNode;
  /** The note is money you still have to pay. */
  owed?: boolean;
}) {
  const { t } = useTranslation();
  const missing = state === 'error' ? t('overview.unavailable') : none;
  return (
    <li>
      <Link to={`../${to}`} relative="path">
        <Icon aria-hidden="true" />
        <span className={styles.name}>{name}</span>
        {state === 'pending' ? (
          <Skeleton className="h-5 w-16" />
        ) : missing ? (
          <span className={cn(styles.value, styles.none)}>{missing}</span>
        ) : (
          <span className={cn(styles.value, 'tabular-nums')}>
            {meaning && <span className="sr-only">{meaning} </span>}
            {value}
          </span>
        )}
        <ChevronRight className={styles.chevron} aria-hidden="true" />
        {state === 'ready' && !missing && (
          <>
            {progress && progress.total > 0 && (
              <span
                role="progressbar"
                aria-label={name}
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.done}
                className={styles.track}
              >
                <span
                  className="fill-in"
                  style={{ width: `${(progress.done / progress.total) * 100}%` }}
                />
              </span>
            )}
            {note && <span className={cn(styles.note, owed && styles.owed)}>{note}</span>}
          </>
        )}
      </Link>
    </li>
  );
}
