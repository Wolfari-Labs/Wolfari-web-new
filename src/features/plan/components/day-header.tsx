import { useEffect, useId, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Droplet, X } from 'lucide-react';
import {
  clock,
  hourInVietnam,
  hourKind,
  hoursInWords,
  rainyParts,
  shownHours,
} from '@/features/weather/hourly';
import { hasWeather } from '@/features/weather/queries';
import { temperatureRange, weatherKind, type WeatherKind } from '@/features/weather/weather-format';
import type { DailyForecast, WeatherResult } from '@/features/weather/weather-repository';
import { WeatherCredit } from '@/features/weather/weather-view';
import { cn } from '@/lib/utils';
import { formatPlanDay, longDay } from '../format';
import styles from './day-view.module.css';
import { HourArt, SkyPicture, WeatherArt } from './sky-art';

/**
 * The forecast in a sentence or two: by the hour when the server knows the hours (today only those
 * still to come, from `from`), else the day's own chance of rain; then its UV index.
 */
function weatherInWords(forecast: DailyForecast, from: number | null, t: TFunction) {
  if (forecast.observed) return [t('weather.observedNote')];
  const percent = (rain: number) => Math.round(rain * 100);
  const words = hoursInWords(forecast.hours ?? [], from ?? 0);
  const rain = !words
    ? forecast.rain !== null &&
      `${t('dayView.header.hours.rain', { percent: percent(forecast.rain) })}.`
    : !words.dry
      ? [
          t('dayView.header.hours.wettest', {
            percent: percent(words.wettest.rain),
            time: clock(words.wettest.hour),
          }),
          words.drier &&
            t('dayView.header.hours.drier', {
              percent: percent(words.drier.rain),
              time: clock(words.drier.hour),
            }),
        ]
      : from !== null
        ? t('dayView.header.hours.dryAhead')
        : t('dayView.header.hours.dry', {
            degrees: Math.round(words.warmest.temperatureC),
            time: clock(words.warmest.hour),
          });
  const uv = forecast.uv !== null && t('dayView.header.hours.uv', { uv: Math.round(forecast.uv) });
  return [rain, uv].flat().filter((sentence) => typeof sentence === 'string');
}

/** The kind of day in a few words; a rainy one says when, once the server knows the hours. */
function skyInWords(kind: WeatherKind, forecast: DailyForecast, t: TFunction) {
  const parts = kind === 'rain' ? rainyParts(forecast.hours) : [];
  const [first, second] = parts;
  if (!first) return t(`weather.kind.${kind}`);
  if (!second) return t(`dayView.header.rainy.${first}`);
  if (parts.length > 2) return t('dayView.header.rainy.most');
  return t('dayView.header.rainy.two', {
    first: t(`dayView.header.part.${first}`),
    second: t(`dayView.header.part.${second}`),
  });
}

/** A day's name on the sky its forecast promises. The weather by the hour opens below on request. */
export function DayHeader({
  date,
  today,
  count,
  left,
  place,
  goesThere,
  hasPoint,
  timeZone,
  now,
  weather,
  loading,
}: {
  date: string;
  /** This is today, in the trip's time zone. */
  today: boolean;
  /** Activities planned for the day, and how many of them are still to do. */
  count: number;
  left: number;
  /** Where the forecast is for. */
  place: string | undefined;
  /** The day really is at that place; an empty day only borrows it for its forecast. */
  goesThere: boolean;
  hasPoint: boolean;
  timeZone: string;
  now: number;
  weather: WeatherResult | undefined;
  loading: boolean;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  /** Close and hand the keyboard back to the line that opened it. */
  const shut = () => {
    setOpen(false);
    toggle.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        if (panel.current?.contains(document.activeElement)) toggle.current?.focus();
      } else if (box.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const forecast = weather?.forecast;
  const kind = forecast ? weatherKind(forecast) : null;
  const hours = forecast?.hours ?? [];
  const sentences = forecast ? weatherInWords(forecast, today ? hourInVietnam(now) : null, t) : [];
  const summary = today
    ? t('dayView.header.left', { count: left })
    : count
      ? t('itinerary.days.activityCount', { count })
      : t('dayView.header.none');
  return (
    <section ref={box} aria-labelledby={`${id}-name`} className={styles.header}>
      <div className={styles.picture}>
        <SkyPicture kind={kind} />
      </div>
      <div className={styles.words}>
        <p className={styles.where}>
          {place && goesThere && (
            <>
              <span className="truncate">{place}</span>
              <i aria-hidden="true" />
            </>
          )}
          <span className="shrink-0">{summary}</span>
        </p>
        <h2
          id={`${id}-name`}
          tabIndex={-1}
          data-day-name=""
          className={`${styles.name} outline-none`}
        >
          {today
            ? t('dayView.header.today', {
                weekday: formatPlanDay(date, i18n.language, { weekday: 'long' }),
              })
            : longDay(date, i18n.language)}
        </h2>
        {forecast && kind ? (
          <button
            ref={toggle}
            type="button"
            aria-expanded={open}
            aria-controls={`${id}-weather`}
            onClick={() => setOpen((shown) => !shown)}
            className={styles.weather}
          >
            <WeatherArt kind={kind} className="size-7" />
            <b>{temperatureRange(forecast)}</b>
            <span>{skyInWords(kind, forecast, t)}</span>
            <span className="sr-only">{t('dayView.header.weatherMore')}</span>
            <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
          </button>
        ) : (
          <p className="min-h-11 py-2.5 text-[15px] leading-6 text-muted-foreground">
            {loading
              ? ' '
              : !hasPoint
                ? t('dayView.header.noPlace')
                : hasWeather(date, timeZone)
                  ? t('dayView.header.unknown')
                  : t('dayView.header.soon')}
          </p>
        )}
      </div>
      {weather && forecast && open && (
        <div
          ref={panel}
          id={`${id}-weather`}
          role="group"
          aria-label={t('dayView.header.hours.label')}
          className={styles.forecast}
        >
          <div className="flex items-center gap-2">
            <p className="flex min-w-0 flex-1 text-base leading-6 font-semibold text-ink">
              {place && (
                <>
                  <span className="truncate">{place}</span>
                  <span className="shrink-0 whitespace-pre"> · </span>
                </>
              )}
              <span className="shrink-0">
                {formatPlanDay(date, i18n.language, { day: 'numeric', month: 'numeric' })} ·{' '}
                {temperatureRange(forecast)}C
              </span>
            </p>
            <button
              type="button"
              aria-label={t('dayView.header.weatherClose')}
              onClick={shut}
              className="grid size-11 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-surface-muted hover:text-foreground"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          {shownHours(hours).length > 0 && (
            <ol className="mt-1 mr-3 flex">
              {shownHours(hours).map((item) => {
                const sky = hourKind(item);
                return (
                  <li
                    key={item.hour}
                    className="grid min-w-0 flex-1 justify-items-center gap-1.5 text-[15px] leading-5 text-muted-foreground tabular-nums"
                  >
                    <span>{clock(item.hour)}</span>
                    <HourArt kind={sky} className="size-8" />
                    <span className="sr-only">
                      {t(`dayView.header.hours.kind.${sky === 'cloudNight' ? 'cloud' : sky}`)}
                    </span>
                    <b className="text-xl leading-7 font-semibold text-ink">
                      {Math.round(item.temperatureC)}°
                    </b>
                    <span className="flex items-center gap-1 text-info">
                      <Droplet className="size-4" aria-hidden="true" />
                      <span aria-hidden="true">{Math.round(item.rain * 100)}%</span>
                      <span className="sr-only">
                        {t('dayView.header.hours.rain', { percent: Math.round(item.rain * 100) })}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <p
            className={cn(
              'mr-3 text-[15px] leading-6 text-muted-foreground',
              shownHours(hours).length > 0 && 'mt-4 border-t border-border pt-3.5',
            )}
          >
            {sentences.join(' ')}
          </p>
          <WeatherCredit
            credits={weather.credits}
            stale={weather.stale}
            className="mt-1 text-[13px] leading-5"
          />
        </div>
      )}
    </section>
  );
}
