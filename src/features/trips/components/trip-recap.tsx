import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Receipt, Users, Wallet } from '@/components/brand/icons';
import { Skeleton } from '@/components/ui/card';
import { TripMap } from '@/features/plan/components/trip-map';
import { formatPlanDay } from '@/features/plan/format';
import {
  buildStops,
  coordinate,
  groupByDay,
  tripDates,
  type Stop,
} from '@/features/plan/itinerary-model';
import type { Plan } from '@/features/plan/plan-repository';
import type { usePlan } from '@/features/plan/queries';
import { useForecasts } from '@/features/weather/queries';
import { dayRain, temperatureRange } from '@/features/weather/weather-format';
import type { DailyForecast } from '@/features/weather/weather-repository';
import { WeatherCredit } from '@/features/weather/weather-view';
import { formatCompactVnd, formatTripRange, formatVnd, tripDayCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { rowState, useSpending } from '../overview-model';
import { useTripMembers, useTripRecap } from '../queries';
import type { Trip } from '../trips-repository';
import { useTripTodos } from '../workspace-badges';
import { ItineraryLink, OverviewCard, SectionRow } from './overview-card';
import { TripHero } from './trip-hero';
import styles from './trip-overview.module.css';
import { TripTodos } from './trip-today';

type PlanQuery = ReturnType<typeof usePlan>;

/** Activities named for one day before the rest are summed up. */
const DAY_LIMIT = 3;
/** Members named before the rest are summed up. */
const CREW_LIMIT = 3;

/** The finished trip's cover with the few numbers that sum it up laid over it. */
function RecapHero({ trip, title, plan }: { trip: Trip; title: string; plan: PlanQuery }) {
  const { t, i18n } = useTranslation();
  const members = useTripMembers(trip.id);
  const spending = useSpending(trip);
  const { data: recap } = useTripRecap(trip, plan.data?.plan_version);
  const stats = [
    {
      label: t('overview.recap.days'),
      value: tripDayCount(trip.start_at, trip.end_at, trip.timezone),
    },
    {
      label: t('overview.recap.places'),
      value: recap?.places.planned ?? plan.data?.selected_locations.length,
    },
    { label: t('overview.recap.members'), value: recap?.members.current ?? members.data?.length },
    {
      label: t('overview.recap.spent'),
      value:
        spending.fund.data === null
          ? '–'
          : spending.expenses.data && formatCompactVnd(spending.total.toString(), i18n.language),
    },
  ];
  return (
    <TripHero trip={trip} label={title}>
      <div>
        <p className="text-[15px] text-white/90">
          {formatTripRange(trip.start_at, trip.end_at, trip.timezone, i18n.language)}
        </p>
        <h2 className="text-[28px] leading-9 font-extrabold tracking-[-0.02em]">{title}</h2>
        {recap && (
          <p className="mt-1 text-sm text-white/90">
            {(['activities', 'places', 'packing'] as const)
              .flatMap((kind) => {
                const { confirmed, planned } = recap[kind];
                return confirmed === null
                  ? []
                  : [t(`overview.recap.recorded.${kind}`, { confirmed, planned })];
              })
              .join(' · ')}
          </p>
        )}
      </div>
      <dl aria-label={t('overview.recap.stats')}>
        {stats.map((stat) => (
          <div key={stat.label}>
            <dt className="text-[13px] whitespace-nowrap text-white/85">{stat.label}</dt>
            <dd className="text-xl leading-7 font-extrabold whitespace-nowrap tabular-nums">
              {stat.value ?? <Skeleton className="mt-1 h-5 w-10 bg-white/25" />}
            </dd>
          </div>
        ))}
      </dl>
    </TripHero>
  );
}

/**
 * The weather measured where the group was each day: the saved day anchor when the API supplies
 * one, else the first located place of the day, else the trip's first located place.
 */
function useJourneyWeather(trip: Trip, plan: Plan | undefined) {
  const dates = tripDates(trip);
  const days = plan ? groupByDay(plan, dates, trip.timezone).days : null;
  const places = new Map(plan?.selected_locations.map((place) => [place.id, place]) ?? []);
  const fallback = plan?.selected_locations.find((place) => coordinate(place));
  const anchors = new Map(
    plan?.day_anchors?.map((anchor) => [anchor.plan_date, anchor.selected_location_id]),
  );
  const forecasts = useForecasts(
    dates.map((date) => {
      if (plan?.day_anchors) {
        const location = places.get(anchors.get(date) ?? '');
        return { date, point: location ? coordinate(location) : null };
      }
      const here = (days?.get(date) ?? [])
        .map((activity) => places.get(activity.selected_location_id ?? ''))
        .find((place) => place && coordinate(place));
      const place = here ?? fallback;
      return { date, point: place ? coordinate(place) : null };
    }),
    trip.timezone,
  );
  const results = forecasts.map((query) => query.data);
  return {
    byDate: new Map(dates.map((date, index) => [date, results[index]?.forecast ?? null])),
    credits: results.find((result) => result?.credits.length)?.credits ?? [],
    stale: results.some((result) => result?.stale),
  };
}

/** "27–33°, không mưa": what was measured, or the chance of rain for a day not over yet. */
function DayWeather({ forecast }: { forecast: DailyForecast }) {
  const { t } = useTranslation();
  const rain = dayRain(forecast);
  return (
    <span className="text-[13px] whitespace-nowrap text-muted-foreground tabular-nums">
      {[
        temperatureRange(forecast),
        rain !== null &&
          (forecast.observed
            ? t(rain >= 0.5 ? 'weather.observed.rained' : 'weather.observed.dry')
            : t('weather.rain', { percent: Math.round(rain * 100) })),
      ]
        .filter(Boolean)
        .join(', ')}
    </span>
  );
}

/** Something the group did or picked; with a place on the map, picking it points the map there. */
function Visit({
  title,
  stop,
  active,
  onSelect,
}: {
  title: string;
  stop: Stop | undefined;
  active: boolean;
  onSelect: (id: string) => void;
}) {
  if (!stop?.coordinate) return <span className={styles.visit}>{title}</span>;
  return (
    <button
      type="button"
      aria-pressed={active}
      title={stop.location.name}
      onClick={() => onSelect(stop.location.id)}
      className={cn(styles.visit, 'hover:text-primary')}
    >
      <span className={cn(styles.pin, 'tabular-nums')}>{stop.number}</span>
      {title}
    </button>
  );
}

/** Day by day what the group did and the weather it had, beside the same places on a map. */
function JourneyCard({ trip, plan }: { trip: Trip; plan: PlanQuery }) {
  const { t, i18n } = useTranslation();
  const [activeId, setActiveId] = useState<string | null>(null);
  const weather = useJourneyWeather(trip, plan.data);
  const dates = tripDates(trip);
  const data = plan.data;
  const days = data ? groupByDay(data, dates, trip.timezone).days : null;
  const scheduled = days ? [...days.values()].some((list) => list.length > 0) : false;
  const stops = data ? buildStops(data, trip.timezone) : [];
  const stopOf = new Map(stops.map((stop) => [stop.location.id, stop]));
  // Places picked but never given an activity: on the map, so named here too.
  const others = stops.filter((stop) => stop.activities.length === 0);
  const select = (id: string) => setActiveId((current) => (current === id ? null : id));

  return (
    <OverviewCard
      title={t('overview.recap.journey')}
      aside={<ItineraryLink />}
      className={styles.grows}
    >
      {plan.isPending ? (
        <Skeleton className="h-60 rounded-2xl" />
      ) : plan.isError ? (
        <p className="text-[15px] text-muted-foreground">{t('overview.unavailable')}</p>
      ) : (
        <div className={cn(stops.some((stop) => stop.coordinate) && styles.withMap)}>
          <div className="min-w-0">
            {scheduled && days ? (
              <ol className={styles.journey}>
                {dates.map((date, index) => {
                  const activities = days.get(date) ?? [];
                  const forecast = weather.byDate.get(date);
                  return (
                    <li key={date}>
                      <p className="grid">
                        <span className="font-bold text-ink">
                          {t('overview.recap.dayLabel', { day: index + 1 })}
                        </span>
                        <span className="text-[13px] whitespace-nowrap text-muted-foreground">
                          {formatPlanDay(date, i18n.language, {
                            weekday: 'long',
                            day: 'numeric',
                            month: 'numeric',
                          }).replace(',', '')}
                        </span>
                      </p>
                      <div className={cn(styles.visits, 'grid min-w-0 justify-items-start')}>
                        {activities.slice(0, DAY_LIMIT).map((activity) => {
                          const stop = stopOf.get(activity.selected_location_id ?? '');
                          return (
                            <Visit
                              key={activity.id}
                              title={activity.title}
                              stop={stop}
                              active={Boolean(stop) && stop?.location.id === activeId}
                              onSelect={select}
                            />
                          );
                        })}
                        {activities.length > DAY_LIMIT && (
                          <span className="text-[13px] text-muted-foreground">
                            {t('overview.day.more', { count: activities.length - DAY_LIMIT })}
                          </span>
                        )}
                        {activities.length === 0 && (
                          <span className="text-[15px] text-muted-foreground">
                            {t('overview.recap.dayEmpty')}
                          </span>
                        )}
                      </div>
                      {forecast && <DayWeather forecast={forecast} />}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="text-[15px] text-muted-foreground">
                {t('overview.recap.journeyEmpty')}
              </p>
            )}
            {others.length > 0 && (
              <div className="mt-3">
                <p className="text-[13px] text-muted-foreground">
                  {t(scheduled ? 'overview.recap.otherPlaces' : 'overview.recap.placesTitle')}
                </p>
                <div className={styles.others}>
                  {others.map((stop) => (
                    <Visit
                      key={stop.location.id}
                      title={stop.location.name}
                      stop={stop}
                      active={stop.location.id === activeId}
                      onSelect={select}
                    />
                  ))}
                </div>
              </div>
            )}
            {scheduled && (
              <WeatherCredit
                credits={weather.credits}
                stale={weather.stale}
                className="mt-3 text-[12.5px]"
              />
            )}
          </div>
          {stops.some((stop) => stop.coordinate) && (
            <TripMap
              className={styles.map}
              stops={stops}
              route={[]}
              showRoute={false}
              activeId={activeId}
              onSelect={select}
            />
          )}
        </div>
      )}
    </OverviewCard>
  );
}

/** What the trip came to: the money spent, what is left to settle, and who came along. */
function RecapSummary({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation();
  const members = useTripMembers(trip.id);
  const { fund, expenses, count, total } = useSpending(trip);
  const owed = useTripTodos(trip).find((todo) => todo.kind === 'contribute')?.amount;
  const crew = [...(members.data ?? [])].sort(
    (a, b) => Number(b.role === 'OWNER') - Number(a.role === 'OWNER'),
  );
  const names = crew
    .slice(0, CREW_LIMIT)
    .map((member) =>
      member.id === trip.current_membership.id
        ? `${member.display_name ?? '?'} (${t('crew.badges.you')})`
        : (member.display_name ?? '?'),
    )
    .join(', ');
  const noFund = fund.data === null ? t('overview.fund.none') : undefined;
  return (
    <OverviewCard title={t('overview.recap.summary')} className={styles.grows}>
      <ul className={styles.rows}>
        <SectionRow
          to="budget"
          icon={Receipt}
          name={t('overview.recap.total')}
          state={fund.data === null ? 'ready' : rowState(fund, expenses)}
          value={formatVnd(total, i18n.language)}
          none={noFund}
          note={
            <>
              {t('overview.recap.expenses', { count })}
              {crew.length > 1 && total > 0n && (
                <span className="block">
                  {t('overview.recap.perPerson')}{' '}
                  <span className="whitespace-nowrap tabular-nums">
                    {formatVnd(total / BigInt(crew.length), i18n.language)}
                  </span>
                </span>
              )}
            </>
          }
        />
        <SectionRow
          to="budget"
          icon={Wallet}
          name={t('overview.recap.remaining')}
          state={rowState(fund)}
          value={fund.data ? formatVnd(fund.data.current_balance, i18n.language) : undefined}
          none={noFund}
          note={
            owed
              ? t('overview.fund.owe', { amount: formatVnd(owed, i18n.language) })
              : t('overview.fund.settled')
          }
          owed={Boolean(owed)}
        />
        <SectionRow
          to="crew"
          icon={Users}
          name={t('overview.recap.crew')}
          state={rowState(members)}
          value={t('overview.recap.people', { count: crew.length })}
          none={members.data && crew.length === 0 ? t('overview.recap.crewEmpty') : undefined}
          note={
            crew.length > CREW_LIMIT
              ? `${names} ${t('overview.recap.crewMore', { count: crew.length - CREW_LIMIT })}`
              : names
          }
        />
      </ul>
    </OverviewCard>
  );
}

/** A finished trip looks back: what the group did, spent and who came, not what to prepare. */
export function TripRecap({ trip, title, plan }: { trip: Trip; title: string; plan: PlanQuery }) {
  const todos = useTripTodos(trip);
  return (
    <>
      <RecapHero trip={trip} title={title} plan={plan} />
      <div className={styles.grid}>
        <div className={cn(styles.column, 'trail')}>
          <JourneyCard key={trip.id} trip={trip} plan={plan} />
          <TripTodos todos={todos} />
        </div>
        <div className={cn(styles.column, 'trail')}>
          <RecapSummary trip={trip} />
        </div>
      </div>
    </>
  );
}
