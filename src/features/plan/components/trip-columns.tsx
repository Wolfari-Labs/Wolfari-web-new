import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { dayRain, temperatureRange, weatherKind } from '@/features/weather/weather-format';
import type { DailyForecast } from '@/features/weather/weather-repository';
import { clockOf } from '@/lib/clock';
import { cn } from '@/lib/utils';
import { longDay } from '../format';
import type { Activity } from '../plan-repository';
import type { Visit } from '../schedule-model';
import { activityArt } from '../sky-model';
import styles from './day-view.module.css';
import { ActivityArt, WeatherArt } from './sky-art';
import { Grip, type RowHandlers } from './sky-row';

export interface TripColumn {
  date: string;
  rows: {
    activity: Activity;
    visit: Visit;
    moved: boolean;
    late: boolean;
    phase?: 'slot' | 'ghost';
    done: boolean;
  }[];
  forecast: DailyForecast | null | undefined;
  clashes: number;
}

/** Every day side by side: names, times and nothing else. Drag between the days, or open one. */
export function TripColumns({
  columns,
  aim,
  handlers,
  instructions,
  onDay,
  onActivity,
  onClash,
  empty,
}: {
  columns: TripColumn[];
  /** The day an activity is being held over. */
  aim: string | null;
  handlers: RowHandlers | null;
  instructions: string;
  onDay: (date: string) => void;
  onActivity: (date: string, id: string) => void;
  onClash: (date: string) => void;
  empty: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  return (
    <ol className={styles.columns}>
      {columns.map(({ date, rows, forecast, clashes }) => {
        const name = longDay(date, i18n.language);
        const rain = forecast && !forecast.observed ? dayRain(forecast) : null;
        return (
          <li
            key={date}
            aria-label={name}
            data-aim={aim === date ? '' : undefined}
            className={styles.column}
          >
            <button
              type="button"
              aria-label={t('dayView.all.openDay', { day: name })}
              onClick={() => onDay(date)}
              className="grid w-full gap-0.5 rounded-lg text-left"
            >
              <span className={styles.columnName}>{name}</span>
              <span className="flex min-h-6 items-center gap-1.5 text-sm text-muted-foreground">
                {forecast ? (
                  <>
                    <WeatherArt kind={weatherKind(forecast)} className="size-5" />
                    {temperatureRange(forecast)}
                    {rain !== null &&
                      rain >= 0.3 &&
                      `, ${t('dayView.all.rain', { percent: Math.round(rain * 100) })}`}
                  </>
                ) : (
                  t('weather.noneShort')
                )}
              </span>
            </button>
            <ul data-zone={date} className={styles.cards}>
              {rows.map(({ activity, visit, moved, late, phase, done }) => (
                <li
                  key={activity.id}
                  id={`activity-${activity.id}`}
                  data-row={activity.id}
                  data-shape="card"
                  tabIndex={-1}
                  className={cn(styles.card, phase && styles[phase])}
                >
                  <button
                    type="button"
                    data-face=""
                    onClick={() => onActivity(date, activity.id)}
                    onPointerDown={(event) => handlers?.grab(event, activity.id, false)}
                    className={styles.cardMain}
                  >
                    <ActivityArt
                      name={activityArt(activity)}
                      className={cn('size-7', done && 'opacity-55')}
                    />
                    <span className="grid min-w-0">
                      <span
                        className={styles.cardTime}
                        data-late={late && !moved ? '' : undefined}
                        data-moved={moved ? '' : undefined}
                      >
                        {visit.start === null ? t('dayView.list.free') : clockOf(visit.start)}
                      </span>
                      <span className={cn(styles.cardTitle, done && 'text-muted-foreground')}>
                        {activity.title}
                      </span>
                    </span>
                  </button>
                  {handlers && (
                    <Grip activity={activity} handlers={handlers} instructions={instructions} />
                  )}
                </li>
              ))}
              {rows.length === 0 && (
                <li className="py-5 text-[15px] text-muted-foreground">{empty}</li>
              )}
            </ul>
            {clashes > 0 && (
              <button
                type="button"
                onClick={() => onClash(date)}
                className="-ml-2 inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-left text-sm font-semibold text-warning hover:bg-surface-muted"
              >
                {t('dayView.clash.notice', { count: clashes })}
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
