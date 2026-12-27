import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDuration } from '../format';
import { localTime, type Stop } from '../itinerary-model';
import type { Activity } from '../plan-repository';
import { activityArt } from '../sky-model';
import { ActivityArt } from './sky-art';
import { Directions, type RowDone } from './sky-row';

/** On the day itself: what comes next, how to get there, and one tap when it is done. */
export function NowCard({
  activity,
  stop,
  now,
  timeZone,
  done,
}: {
  activity: Activity;
  stop: Stop | undefined;
  now: number;
  timeZone: string;
  done: RowDone;
}) {
  const { t } = useTranslation();
  if (!activity.starts_at || !activity.ends_at) return null;
  const wait = (Date.parse(activity.starts_at) - now) / 1000;
  const start = localTime(activity.starts_at, timeZone);
  const end = localTime(activity.ends_at, timeZone);
  return (
    <section
      aria-label={t('dayView.now.label')}
      className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-primary-soft px-5 py-4"
    >
      <ActivityArt name={activityArt(activity)} className="size-12" />
      <div className="min-w-0 flex-[1_1_11rem]">
        <p className="text-sm font-medium text-primary-soft-foreground">
          {wait > 0
            ? t('dayView.now.next', { wait: formatDuration(wait, t) })
            : t('dayView.now.current', { time: end })}
        </p>
        <h3 className="text-xl leading-7 font-semibold break-words text-ink">{activity.title}</h3>
        <p className="text-[15px] leading-6 text-muted-foreground">
          {start} – {end}
          {stop && ` · ${stop.location.name}`}
        </p>
      </div>
      <div className="flex gap-2">
        {stop && (
          <Directions
            stop={stop}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-surface px-4 text-sm font-semibold text-ink transition-colors hover:text-primary"
          />
        )}
        {!done.disabled && (
          <Button onClick={done.onChange}>
            <Check aria-hidden="true" />
            {t('dayView.row.done')}
          </Button>
        )}
      </div>
    </section>
  );
}
