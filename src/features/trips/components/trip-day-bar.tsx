import { useTranslation } from 'react-i18next';
import { Droplets, Sun } from 'lucide-react';
import { coordinate } from '@/features/plan/itinerary-model';
import type { Plan } from '@/features/plan/plan-repository';
import { useForecasts } from '@/features/weather/queries';
import {
  dayRain,
  temperatureRange,
  useWeatherDescription,
} from '@/features/weather/weather-format';
import { FORECAST_DAYS } from '@/features/weather/weather-repository';
import { WeatherCredit } from '@/features/weather/weather-view';
import { formatTripRange } from '@/lib/format';
import { cn } from '@/lib/utils';
import { daysUntilStart } from '../dashboard-model';
import { activitiesOn, type FocusDay } from '../overview-model';
import type { Trip } from '../trips-repository';
import { TripHero } from './trip-hero';
import styles from './trip-overview.module.css';

/** The weather where the group is that day: the saved day anchor when the API supplies one. */
function useDayWeather(trip: Trip, plan: Plan | undefined, focus: FocusDay | null) {
  const activities = focus && plan ? activitiesOn(trip, plan, focus.date) : [];
  const places = new Map(plan?.selected_locations.map((place) => [place.id, place]) ?? []);
  const anchor = plan?.day_anchors?.find((item) => item.plan_date === focus?.date);
  const located = plan?.day_anchors
    ? places.get(anchor?.selected_location_id ?? '')
    : (activities
        .map((activity) => places.get(activity.selected_location_id ?? ''))
        .find((place) => place && coordinate(place)) ??
      plan?.selected_locations.find((place) => coordinate(place)));
  const point = located ? coordinate(located) : null;
  const [forecast] = useForecasts(focus ? [{ date: focus.date, point }] : [], trip.timezone);
  return { result: forecast?.data, place: located?.name };
}

/** Where the trip stands, over its photo: the day or the countdown, its dates, that day's weather. */
export function TripDayBar({
  trip,
  title,
  plan,
  focus,
}: {
  trip: Trip;
  title: string;
  plan: Plan | undefined;
  focus: FocusDay | null;
}) {
  const { t, i18n } = useTranslation();
  const describe = useWeatherDescription();
  const { result, place } = useDayWeather(trip, plan, focus);
  const forecast = result?.forecast;
  const rain = forecast ? dayRain(forecast) : null;
  const opensIn = focus?.kind === 'first' ? daysUntilStart(trip) - FORECAST_DAYS + 1 : 0;
  const where = [focus?.kind === 'first' && t('overview.day.first'), place]
    .filter(Boolean)
    .join(', ');
  return (
    <TripHero trip={trip} label={title}>
      <div>
        <p className="text-[15px] text-white/90">
          {formatTripRange(trip.start_at, trip.end_at, trip.timezone, i18n.language)}
        </p>
        <h2 className="text-[28px] leading-9 font-extrabold tracking-[-0.02em]">{title}</h2>
      </div>
      {result && forecast ? (
        <div role="group" aria-label={describe(forecast, place)}>
          <p className={cn(styles.facts, 'tabular-nums')}>
            <strong>{temperatureRange(forecast)}</strong>
            {rain !== null && (
              <span>
                <Droplets aria-hidden="true" />
                {t('overview.weather.rain', { percent: Math.round(rain * 100) })}
              </span>
            )}
            {forecast.uv !== null && (
              <span>
                <Sun aria-hidden="true" />
                {t('weather.uv', { uv: Math.round(forecast.uv) })}
              </span>
            )}
          </p>
          <div className={styles.source}>
            {where && <span>{where} ·</span>}
            <WeatherCredit
              credits={result.credits}
              stale={result.stale}
              short
              className="text-[12.5px] text-inherit [&_a:hover]:text-white"
            />
          </div>
        </div>
      ) : (
        opensIn > 0 && (
          <p className="text-[15px] text-white/90">
            {t('prepare.weatherLater', { count: opensIn })}
          </p>
        )
      )}
    </TripHero>
  );
}
