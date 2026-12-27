import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Check, ChevronRight, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { formatPlanDay } from '@/features/plan/format';
import { localTime, upNext } from '@/features/plan/itinerary-model';
import type { Activity, Plan } from '@/features/plan/plan-repository';
import { useNow } from '@/features/plan/use-now';
import { formatVnd } from '@/lib/format';
import { cn } from '@/lib/utils';
import { activitiesOn, type FocusDay } from '../overview-model';
import type { Trip } from '../trips-repository';
import type { Todo } from '../workspace-badges';
import { ItineraryLink, OverviewCard } from './overview-card';
import styles from './trip-overview.module.css';

/** Activities shown for the day before pointing to the full itinerary. */
const DAY_LIMIT = 5;

/** Adding happens where the day is planned: the itinerary, opened on that day. */
function AddLink({ date }: { date: string }) {
  const { t } = useTranslation();
  return (
    <Button asChild>
      <Link to={`../itinerary?day=${date}`} relative="path">
        <Plus aria-hidden="true" />
        {t('overview.day.emptyCta')}
      </Link>
    </Button>
  );
}

/** A small drawing for a day still open: a plane on its way to the first pin. */
function OpenDayArt() {
  return (
    <svg viewBox="0 0 120 84" aria-hidden="true" focusable="false">
      <path
        d="M4 74c14-20 30-24 46-10 14-24 36-22 48 0 6-5 12-5 18 0v10z"
        fill="var(--primary-soft)"
      />
      <path
        d="M12 62C28 26 58 22 92 24"
        fill="none"
        stroke="#1BA6A8"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray="1 7"
      />
      <path d="M12 64c-6-7-9-11-9-15a9 9 0 0 1 18 0c0 4-3 8-9 15z" fill="#F28A21" />
      <circle cx="12" cy="49" r="3.4" fill="var(--surface)" />
      <g className={styles.plane}>
        <path
          transform="translate(80 2) rotate(-14 20 20) scale(.8)"
          d="M39 22.3c2 0 3.6.8 3.6 1.7s-1.6 1.7-3.6 1.7H29.2l-7.6 10.6h-3.9l3.6-10.6h-6.6l-3 3.8H8.4l1.8-5.5-1.8-5.5h3.3l3 3.8h6.6l-3.6-10.6h3.9l7.6 10.6z"
          fill="#1BA6A8"
        />
      </g>
    </svg>
  );
}

/** What is done, going on or coming up next; every other activity needs no word. */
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
  if (activity.status === 'COMPLETED')
    return (
      <span className={styles.state}>
        <Check aria-hidden="true" />
        {t('dayView.row.done')}
      </span>
    );
  if (!next || !activity.starts_at || !activity.ends_at) return null;
  const wait = Math.ceil((Date.parse(activity.starts_at) - now) / 60_000);
  const hours = Math.floor(wait / 60);
  const minutes = wait % 60;
  return (
    <span className={styles.state}>
      {wait > 0
        ? hours === 0
          ? t('overview.day.minutesLeft', { minutes })
          : minutes === 0
            ? t('overview.day.hoursLeft', { hours })
            : t('overview.day.timeLeft', { hours, minutes })
        : t('dayView.now.current', { time: localTime(activity.ends_at, timeZone) })}
    </span>
  );
}

/** Today, or the first day of a trip still ahead: when, what and where, nothing else. */
export function TripToday({
  trip,
  plan,
  focus,
  failed,
  className,
}: {
  trip: Trip;
  plan: Plan | undefined;
  focus: FocusDay | null;
  /** The itinerary could not be read. */
  failed: boolean;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  if (!focus)
    return (
      <OverviewCard title={t('overview.day.ended')} aside={<ItineraryLink />} className={className}>
        <p className="text-[15px] text-muted-foreground">{t('overview.day.endedBody')}</p>
      </OverviewCard>
    );

  const day = formatPlanDay(focus.date, i18n.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).replace(',', '');
  const kind = t(`overview.day.${focus.kind}`);
  const activities = plan ? activitiesOn(trip, plan, focus.date) : [];
  const canAdd = plan?.permissions.can_edit;

  if (plan && activities.length === 0 && focus.kind === 'today')
    return (
      <section aria-label={`${kind}, ${day}`} className={cn(styles.card, styles.blank, className)}>
        <OpenDayArt />
        <div>
          <p className="text-sm text-muted-foreground">{day}</p>
          <h3 className="text-[19px] leading-[26px] font-extrabold text-ink">
            {t('overview.day.todayEmpty')}
          </h3>
        </div>
        <span className={styles.actions}>
          <ItineraryLink />
          {canAdd && <AddLink date={focus.date} />}
        </span>
      </section>
    );

  const next = focus.kind === 'today' ? upNext(activities, now) : undefined;
  // A long day opens around what comes next instead of at the morning that is over.
  const from = next
    ? Math.max(0, Math.min(activities.indexOf(next) - 1, activities.length - DAY_LIMIT))
    : 0;
  const shown = activities.slice(from, from + DAY_LIMIT);
  const places = new Map(plan?.selected_locations.map((place) => [place.id, place]) ?? []);
  return (
    <OverviewCard
      label={`${kind}, ${day}`}
      title={
        <>
          <span className={styles.nowrap}>{kind},</span>{' '}
          <span className={styles.nowrap}>{day}</span>
        </>
      }
      aside={<ItineraryLink />}
      className={className}
    >
      {!plan ? (
        failed ? (
          <p className="text-[15px] text-muted-foreground">{t('overview.unavailable')}</p>
        ) : (
          <Skeleton className="h-24 rounded-2xl" />
        )
      ) : activities.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
          <p className="text-[15px] text-muted-foreground">{t('overview.day.empty')}</p>
          {canAdd && <AddLink date={focus.date} />}
        </div>
      ) : (
        <>
          <ol className={styles.day}>
            {shown.map((activity) => {
              const place = places.get(activity.selected_location_id ?? '');
              return (
                <li
                  key={activity.id}
                  className={cn(
                    activity.status === 'COMPLETED' && styles.done,
                    activity === next && styles.next,
                  )}
                >
                  <span className={cn(styles.time, 'tabular-nums')}>
                    {activity.starts_at
                      ? localTime(activity.starts_at, trip.timezone)
                      : t('overview.day.anyTime')}
                  </span>
                  <span className={styles.what}>
                    <strong>{activity.title}</strong>
                    {place && <small className="truncate">{place.name}</small>}
                  </span>
                  <State
                    activity={activity}
                    next={activity === next}
                    now={now}
                    timeZone={trip.timezone}
                  />
                </li>
              );
            })}
          </ol>
          {activities.length > shown.length && (
            <p className="mt-1 text-[13px] text-muted-foreground">
              {t('overview.day.more', { count: activities.length - shown.length })}
            </p>
          )}
        </>
      )}
    </OverviewCard>
  );
}

/** Everything waiting on you, each line opening the place to deal with it. Gone when done. */
export function TripTodos({ todos }: { todos: Todo[] }) {
  const { t, i18n } = useTranslation();
  if (todos.length === 0) return null;
  return (
    <OverviewCard
      title={t('overview.todos.title')}
      aside={
        <span className="text-[13px] text-muted-foreground tabular-nums">
          {t('overview.todos.count', { count: todos.length })}
        </span>
      }
    >
      <ul className={styles.todos}>
        {todos.map((todo) => (
          <li key={todo.kind}>
            <Link to={`../${todo.to}`} relative="path">
              <span>
                {t(`overview.todos.${todo.kind}`, {
                  count: todo.count,
                  amount: formatVnd(todo.amount ?? 0n, i18n.language),
                })}
              </span>
              <ChevronRight aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </OverviewCard>
  );
}
