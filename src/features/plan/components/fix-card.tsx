import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { clockOf } from '@/lib/clock';
import { cn } from '@/lib/utils';
import { formatDuration } from '../format';
import type { Activity } from '../plan-repository';
import type { Visit } from '../schedule-model';
import styles from './day-view.module.css';

const HOUR = 60;

/** Two activities whose times do not fit, drawn on one short time line, and the smallest fix. */
export function FixCard({
  index,
  total,
  first,
  second,
  place,
  travelMinutes,
  overlap,
  fix,
  saving,
  onApply,
  onChoose,
  onSuggest,
  onClose,
}: {
  index: number;
  total: number;
  first: { activity: Activity; visit: Visit };
  second: { activity: Activity; visit: Visit };
  /** Where the second one is, for a journey that is too tight. */
  place: string | undefined;
  travelMinutes: number;
  overlap: boolean;
  /** What would end the clash; null when nothing in the day does. */
  fix: { activity: Activity; start: number } | null;
  saving: boolean;
  onApply: () => void;
  onChoose: () => void;
  /** Has the whole day planned again; absent when the server cannot. */
  onSuggest?: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  // It takes the place of the button that opened it, or of the clash fixed a moment ago.
  const name = useRef<HTMLHeadingElement>(null);
  useEffect(() => name.current?.focus({ preventScroll: true }), []);
  const from = first.visit.start ?? 0;
  const to = second.visit.start ?? 0;
  const ends = from + first.visit.length;
  const arrive = ends + (overlap ? 0 : travelMinutes);
  const close = to + second.visit.length;
  const lastHour = Math.ceil(Math.max(arrive, close) / HOUR);
  const firstHour = lastHour - Math.max(4, lastHour - Math.floor(Math.min(from, to) / HOUR));
  const span = (lastHour - firstHour) * HOUR;
  const at = (minute: number) => `${((minute - firstHour * HOUR) / span) * 100}%`;
  const wide = (start: number, end: number) => `${((end - start) / span) * 100}%`;
  const words = {
    first: first.activity.title,
    second: second.activity.title,
    end: clockOf(ends),
    start: clockOf(to),
  };
  // At most seven hours are named, so they never run into each other.
  const step = Math.ceil((lastHour - firstHour) / 6);
  const hours = Array.from(
    { length: Math.floor((lastHour - firstHour) / step) + 1 },
    (_, hour) => firstHour + hour * step,
  );
  return (
    <section aria-label={t('dayView.clash.label')} className={styles.fix}>
      <div className="flex items-start gap-3">
        <h3 ref={name} tabIndex={-1} className="min-w-0 flex-1 outline-none">
          {overlap ? t('dayView.clash.overlap') : t('dayView.clash.late', { title: words.second })}
        </h3>
        {total > 1 && (
          <span className="shrink-0 pt-0.5 text-sm">
            {t('dayView.clash.count', { index, total })}
          </span>
        )}
        <button
          type="button"
          aria-label={t('dayView.clash.close')}
          onClick={onClose}
          className="-mt-1.5 -mr-2 grid size-9 shrink-0 place-items-center rounded-full hover:bg-surface/60"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <p>
        {overlap
          ? t('dayView.clash.overlapBody', words)
          : t('dayView.clash.lateBody', {
              ...words,
              place: place ?? words.second,
              travel: formatDuration(travelMinutes * 60, t),
            })}
      </p>
      <div className={styles.chart} aria-hidden="true">
        <div className={styles.bars}>
          <span
            className={styles.hot}
            style={{
              left: at(to),
              width: wide(to, overlap ? Math.min(ends, close) : arrive),
            }}
          />
          <span
            className={cn(styles.span, styles.first)}
            style={{ marginLeft: at(from), width: wide(from, ends) }}
          >
            {words.first}
          </span>
          {!overlap && (
            <span
              className={cn(styles.span, styles.between)}
              style={{ marginLeft: at(ends), width: wide(ends, arrive) }}
            >
              {t('dayView.clash.travel')}
            </span>
          )}
          <span
            className={cn(styles.span, styles.second)}
            style={{ marginLeft: at(to), width: wide(to, close) }}
          >
            {words.second}
          </span>
        </div>
        <div className={styles.ticks}>
          {hours.map((hour) => (
            <span key={hour}>{clockOf(hour * HOUR)}</span>
          ))}
        </div>
      </div>
      {!fix && <p>{t('dayView.clash.noRoom')}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {fix && (
          <Button
            loading={saving}
            onClick={onApply}
            className="h-auto min-h-11 max-w-full shrink py-2 whitespace-normal"
          >
            {t('dayView.clash.moveLabel', { title: fix.activity.title, time: clockOf(fix.start) })}
          </Button>
        )}
        <Button variant="ghost" onClick={onChoose}>
          {t('dayView.clash.choose')}
        </Button>
        {onSuggest && (
          <Button variant="ghost" onClick={onSuggest} className="text-primary">
            <Sparkles aria-hidden="true" />
            {t('planner.redoDay')}
          </Button>
        )}
      </div>
    </section>
  );
}
