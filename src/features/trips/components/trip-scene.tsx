import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Camera, ChevronDown, Droplet, LoaderCircle, Plus } from 'lucide-react';
import { BrandIcon } from '@/components/brand/brand-icon';
import { Skeleton } from '@/components/ui/card';
import { toast } from '@/components/ui/toaster';
import { formatPlanDay } from '@/features/plan/format';
import {
  groupByDay,
  localDate,
  localTime,
  tripDates,
  upNext,
} from '@/features/plan/itinerary-model';
import type { Activity } from '@/features/plan/plan-repository';
import type { usePlan } from '@/features/plan/queries';
import { useNow } from '@/features/plan/use-now';
import { temperatureRange } from '@/features/weather/weather-format';
import { WeatherCredit } from '@/features/weather/weather-view';
import { cn } from '@/lib/utils';
import { daysUntilStart } from '../dashboard-model';
import { isPast, openingDay, openingRow, useTripWeather } from '../overview-model';
import { settingsSections } from '../trip-settings-sections';
import type { Trip } from '../trips-repository';
import { useCoverPick } from '../use-cover-pick';
import { Cover } from './trip-card';
import styles from './trip-overview.module.css';

type PlanQuery = ReturnType<typeof usePlan>;

/** The height of one activity; the list always shows two and stops on whole ones. */
const ROW = 64;
/** More days than this no longer fit side by side, so the strip slides. */
const DAYS_IN_VIEW = 7;

const pace = (): ScrollBehavior =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

/** Choosing the photo right where it shows. */
function CoverButton({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const { cover, pick } = useCoverPick(trip, (problem) => {
    if (problem) toast({ title: problem, tone: 'error' });
  });
  const label = t(
    trip.cover_image_available ? 'overview.changeCover' : 'workspace.settings.coverPick',
  );
  const Icon = cover.isPending ? LoaderCircle : Camera;
  return (
    <>
      <button
        type="button"
        disabled={cover.isPending}
        aria-label={label}
        title={label}
        onClick={() => input.current?.click()}
        className={styles.cam}
      >
        <Icon aria-hidden="true" className={cover.isPending ? 'animate-spin' : undefined} />
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/jpeg,image/png"
        onChange={(event) => {
          pick(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
    </>
  );
}

function Weather({ trip, plan, dates }: { trip: Trip; plan: PlanQuery; dates: string[] }) {
  const { t } = useTranslation();
  const weather = useTripWeather(trip, plan.data, dates);
  if (!weather) return null;
  return (
    <div className={styles.air}>
      <BrandIcon name="weather" />
      <strong>{temperatureRange(weather.range)}</strong>
      <div className={styles.sky}>
        {weather.rain !== null && (
          <span>
            <Droplet aria-hidden="true" />
            <span className="sr-only">{t('overview.rain')} </span>
            {Math.round(weather.rain * 100)}%
          </span>
        )}
        <WeatherCredit
          credits={weather.credits}
          stale={weather.stale}
          short
          className="text-[length:inherit] text-inherit [&_a:hover]:text-white"
        />
      </div>
    </div>
  );
}

/** Finished, going on, or how long until it starts; every other activity needs no word. */
function State({
  activity,
  next,
  now,
  timeZone,
}: {
  activity: Activity;
  next: boolean;
  now: number;
  timeZone: string;
}) {
  const { t } = useTranslation();
  if (isPast(activity, now)) return <em>{t('dayView.row.done')}</em>;
  if (!next || !activity.starts_at || !activity.ends_at) return null;
  const wait = Math.ceil((Date.parse(activity.starts_at) - now) / 60_000);
  const hours = Math.floor(wait / 60);
  const minutes = wait % 60;
  return (
    <em>
      {wait > 0
        ? hours === 0
          ? t('overview.day.minutesLeft', { minutes })
          : minutes === 0
            ? t('overview.day.hoursLeft', { hours })
            : t('overview.day.timeLeft', { hours, minutes })
        : t('dayView.now.current', { time: localTime(activity.ends_at, timeZone) })}
    </em>
  );
}

function Step({
  label,
  up = false,
  end,
  onClick,
}: {
  label: string;
  up?: boolean;
  /** Nothing more on that side. */
  end: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.step}
      aria-label={label}
      aria-disabled={end}
      onClick={() => !end && onClick()}
    >
      <ChevronDown aria-hidden="true" className={up ? 'rotate-180' : undefined} />
    </button>
  );
}

/** One day's activities, two in view; the arrows, a wheel or a finger bring up the others. */
function DayRoll({
  trip,
  plan,
  date,
  today,
  over,
}: {
  trip: Trip;
  plan: PlanQuery;
  date: string;
  today: boolean;
  over: boolean;
}) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const list = useRef<HTMLOListElement>(null);
  const activities = plan.data
    ? (groupByDay(plan.data, tripDates(trip), trip.timezone).days.get(date) ?? [])
    : [];
  const places = new Map(plan.data?.selected_locations.map((place) => [place.id, place]) ?? []);
  const next = today ? upNext(activities, now) : undefined;
  const count = activities.length;
  const start = next ? openingRow(count, activities.indexOf(next)) : 0;
  // Where the list opens is decided once; the minutes passing must not scroll it away again.
  const [opening] = useState(start);
  const [at, setAt] = useState(opening);
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = opening * ROW;
  }, [opening]);
  const step = (by: number) => list.current?.scrollTo({ top: (at + by) * ROW, behavior: pace() });
  return (
    <>
      {count === 0 ? (
        <p className={cn(styles.roll, styles.free)}>{t('overview.day.empty')}</p>
      ) : (
        <ol
          ref={list}
          className={styles.roll}
          aria-label={t('overview.day.list', {
            day: formatPlanDay(date, i18n.language, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            }),
          })}
          onScroll={(event) => setAt(Math.round(event.currentTarget.scrollTop / ROW))}
        >
          {activities.map((activity) => {
            const place = places.get(activity.selected_location_id ?? '');
            return (
              <li
                key={activity.id}
                className={cn(
                  over
                    ? styles.seen
                    : activity === next
                      ? styles.now
                      : isPast(activity, now) && styles.past,
                )}
              >
                <time>
                  {activity.starts_at
                    ? localTime(activity.starts_at, trip.timezone)
                    : t('overview.day.anyTime')}
                </time>
                <i aria-hidden="true" />
                <div className={styles.what}>
                  <strong>{activity.title}</strong>
                  {place && <span>{place.name}</span>}
                </div>
                {!over && (
                  <State
                    activity={activity}
                    next={activity === next}
                    now={now}
                    timeZone={trip.timezone}
                  />
                )}
              </li>
            );
          })}
        </ol>
      )}
      <div className={styles.act}>
        <Link to={`../itinerary?day=${date}`} relative="path" className={styles.solid}>
          {t('overview.day.open')}
        </Link>
        {count > 2 && (
          <>
            <Step label={t('overview.day.up')} up end={at <= 0} onClick={() => step(-1)} />
            <Step label={t('overview.day.down')} end={at >= count - 2} onClick={() => step(1)} />
          </>
        )}
      </div>
    </>
  );
}

/**
 * The trip over its own photo: how long until it starts, the weather, its days on one line and the
 * chosen day's activities. The frame keeps its height however long the trip or the day is.
 */
export function TripScene({ trip, plan, over }: { trip: Trip; plan: PlanQuery; over: boolean }) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const dates = tripDates(trip);
  const today = localDate(new Date(now), trip.timezone);
  const opening = over ? (dates[0] ?? today) : openingDay(trip, new Date(now));
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked && dates.includes(picked) ? picked : opening;
  const strip = useRef<HTMLDivElement>(null);
  const long = dates.length > DAYS_IN_VIEW;
  const fresh = !over && plan.data?.activities.length === 0;
  const canAdd = plan.data?.permissions.can_edit;
  const until = daysUntilStart(trip, new Date(now));

  const centre = useCallback((date: string, behavior: ScrollBehavior) => {
    const row = strip.current;
    const button = row?.querySelector<HTMLElement>(`[data-date="${date}"]`);
    if (!row || !button) return;
    row.scrollTo?.({
      left: button.offsetLeft - (row.clientWidth - button.offsetWidth) / 2,
      behavior,
    });
  }, []);
  useEffect(() => {
    if (long) centre(opening, 'auto');
  }, [long, opening, centre]);

  return (
    <section
      aria-label={t('overview.scene')}
      className={cn(styles.panel, styles.scene, fresh && styles.fresh)}
    >
      <Cover trip={trip} large wait className={styles.photo} />
      <span aria-hidden="true" className={styles.fog} />
      <div className={styles.shot}>
        {over ? (
          <p className={styles.left}>
            <strong>{dates.length}</strong>
            {t('overview.daysTotal', { count: dates.length })}
          </p>
        ) : (
          until > 0 && (
            <p className={styles.left}>
              <strong>{until}</strong>
              {t('overview.daysLeft', { count: until })}
            </p>
          )
        )}
        {settingsSections(trip).includes('details') && <CoverButton trip={trip} />}
        {!fresh && <Weather trip={trip} plan={plan} dates={over ? dates : [opening]} />}
      </div>
      <div className={styles.duo}>
        <div
          ref={strip}
          role="group"
          aria-label={t('overview.day.strip')}
          className={cn(styles.days, long && styles.long)}
        >
          {dates.map((date) => {
            const isToday = !over && date === today;
            const name = formatPlanDay(date, i18n.language, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            });
            return (
              <button
                key={date}
                type="button"
                data-date={date}
                aria-pressed={date === day}
                aria-label={isToday ? `${name}, ${t('overview.day.today')}` : name}
                className={cn(isToday && styles.today, !over && date > today && styles.far)}
                onClick={() => {
                  setPicked(date);
                  if (long) centre(date, pace());
                }}
              >
                <b>{Number(date.slice(-2))}</b>
                <small>
                  {formatPlanDay(date, i18n.language, {
                    // Vietnamese writes its short form narrow: T2, T3 … CN.
                    weekday: i18n.language === 'vi' ? 'narrow' : 'short',
                  })}
                </small>
              </button>
            );
          })}
        </div>
        {plan.isPending ? (
          <Skeleton className="h-32 rounded-2xl opacity-30" />
        ) : plan.isError ? (
          <div className={styles.blank}>
            <p>{t('overview.unavailable')}</p>
            <button type="button" className={styles.solid} onClick={() => void plan.refetch()}>
              {t('common.retry')}
            </button>
          </div>
        ) : fresh ? (
          <div className={styles.blank}>
            <Link to={`../itinerary?day=${day}`} relative="path" className={styles.solid}>
              {canAdd ? (
                <>
                  <Plus aria-hidden="true" />
                  {t('overview.day.emptyCta')}
                </>
              ) : (
                t('overview.day.open')
              )}
            </Link>
          </div>
        ) : (
          <DayRoll key={day} trip={trip} plan={plan} date={day} today={day === today} over={over} />
        )}
      </div>
    </section>
  );
}
