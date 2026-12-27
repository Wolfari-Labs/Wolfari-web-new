import { type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Lock } from 'lucide-react';
import { BrandIcon } from '@/components/brand/brand-icon';
import { minutesOf } from '@/lib/clock';
import { cn } from '@/lib/utils';
import { ModeIcon } from '../components/route-mode';
import { SkyArt } from '../components/sky-art';
import sky from '../components/day-view.module.css';
import { formatDistance, formatDuration, longDay } from '../format';
import { localTime } from '../itinerary-model';
import type { RouteMode } from '../plan-repository';
import { skyLooks } from '../sky-model';
import { StopPhoto } from './place-photo';
import styles from './planner.module.css';
import type { VisitReason } from './planner-types';
import type { PlannedDay, Row, VisitRow } from './proposal-model';

/** Shorter than this is just breathing room, not free time worth a word. */
const FREE = 30;

function Reason({ row, reason }: { row: VisitRow; reason: VisitReason }) {
  const { t } = useTranslation();
  const time =
    reason === 'OPENS_LATE' ? row.open?.start : reason === 'CLOSES_EARLY' ? row.open?.end : null;
  const plain = reason === 'OPENS_LATE' || reason === 'CLOSES_EARLY';
  const kept = reason === 'FIXED';
  return (
    <li
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[13px] leading-5 font-semibold',
        kept
          ? 'bg-surface-muted text-muted-foreground'
          : reason === 'BEST_TIME' || reason === 'MEAL_TIME'
            ? 'bg-sun-soft text-sun-soft-foreground'
            : 'bg-primary-soft text-primary-soft-foreground',
      )}
    >
      {kept && <Lock className="size-3" strokeWidth={2.5} aria-hidden="true" />}
      {plain && !time
        ? t(`planner.why.${reason}_plain`)
        : t(`planner.why.${reason}`, { time: time ?? '' })}
    </li>
  );
}

function When({ row, timeZone }: { row: Row; timeZone: string }) {
  const { t } = useTranslation();
  return (
    <span className={sky.when}>
      <span className={sky.start}>{localTime(row.start, timeZone)}</span>
      <span>
        <span className="sr-only">{t('planner.result.until')} </span>
        {localTime(row.end, timeZone)}
      </span>
    </span>
  );
}

/** One suggested day: when, where, how to get there and why then. */
export function DayTimeline({
  tripId,
  day,
  timeZone,
  mode,
  numbered,
  onNear,
}: {
  tripId: string;
  day: PlannedDay;
  timeZone: string;
  mode: RouteMode;
  /** The numbers match the pins, so they only show beside the map. */
  numbered: boolean;
  onNear: (locationId: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const looks = skyLooks(
    day.rows.map((row) => ({
      id: row.id,
      start: minutesOf(localTime(row.start, timeZone)),
      length: (Date.parse(row.end) - Date.parse(row.start)) / 60_000,
    })),
    (id) => {
      const row = day.rows.find((item) => item.id === id);
      return row?.kind === 'visit' && row.travel !== null && row.travel.minutes > 0;
    },
  );
  const numbers = new Map(day.visits.map((row, index) => [row.id, index + 1]));
  return (
    <ol
      aria-label={t('planner.result.timeline', { day: longDay(day.date, i18n.language) })}
      className={cn(sky.list, styles.timeline)}
    >
      {day.rows.map((row, index) => {
        const look = looks.get(row.id);
        const leg = row.kind === 'visit' && row.travel?.minutes ? row.travel : null;
        const free = row.kind === 'visit' && row.spare >= FREE ? row.spare : 0;
        const near = row.kind === 'visit' ? row.stop?.location.id : undefined;
        return (
          <li
            key={row.id}
            className={cn(sky.item, leg && sky.far, styles.arrive)}
            style={{ '--row-index': Math.min(index, 10) } as CSSProperties}
            onPointerEnter={near ? () => onNear(near) : undefined}
            onPointerLeave={near ? () => onNear(null) : undefined}
          >
            <span className={sky.sky} style={{ background: look?.sky }} aria-hidden="true">
              <SkyArt decoration={look?.decoration ?? null} />
            </span>
            {leg && (
              <>
                <span
                  className={sky.journey}
                  style={{ background: look?.journey ?? undefined }}
                  aria-hidden="true"
                />
                <div className={sky.leg}>
                  <span className={sky.legIcon}>
                    <ModeIcon mode={mode} className="size-5" />
                  </span>
                  <span className="pl-3 text-[14px] leading-5 text-muted-foreground tabular-nums">
                    {t('planner.result.travelFrom', {
                      time: formatDuration(leg.minutes * 60, t),
                      distance: formatDistance(leg.km * 1000, i18n.language),
                    })}
                    {free > 0 &&
                      ' · ' + t('planner.result.free', { time: formatDuration(free * 60, t) })}
                  </span>
                </div>
              </>
            )}
            {row.kind === 'break' ? (
              <div className={cn(styles.visit, styles.pause)}>
                <When row={row} timeZone={timeZone} />
                <p className="col-span-2 flex items-center gap-2.5 text-[15px] leading-6 font-semibold text-muted-foreground">
                  <BrandIcon name="food" className="size-6" />
                  {t(row.meal === 'LUNCH' ? 'planner.result.lunch' : 'planner.result.dinner')}
                </p>
              </div>
            ) : (
              <div className={styles.visit}>
                <When row={row} timeZone={timeZone} />
                <div className={styles.what}>
                  <p className={sky.title}>
                    {numbered && row.stop && (
                      <span className="mr-2 inline-grid size-[22px] place-items-center rounded-full bg-primary align-[2px] text-[12px] leading-none font-bold text-primary-foreground">
                        {numbers.get(row.id)}
                      </span>
                    )}
                    {row.title}
                  </p>
                  {row.stop && row.stop.location.name !== row.title && (
                    <p className={sky.place}>{row.stop.location.name}</p>
                  )}
                  {row.reasons.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5">
                      {row.reasons.map((reason) => (
                        <Reason key={reason} row={row} reason={reason} />
                      ))}
                    </ul>
                  )}
                </div>
                {row.stop && <StopPhoto tripId={tripId} stop={row.stop} className={styles.photo} />}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
