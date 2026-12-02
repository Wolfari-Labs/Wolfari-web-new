import { useTranslation } from 'react-i18next';
import { CloudRain, CloudSun, Droplets, Sun } from 'lucide-react';
import { formatPlanDay } from '@/features/plan/format';
import { cn } from '@/lib/utils';
import type { Credit, DailyForecast, WeatherResult } from './weather-repository';
import { temperatureRange, useWeatherDescription, weatherKind } from './weather-format';

/** Sun, sun-and-cloud or rain by chance of rain. */
function WeatherIcon({ forecast, className }: { forecast: DailyForecast; className?: string }) {
  const kind = weatherKind(forecast);
  if (kind === 'rain') return <CloudRain className={className} aria-hidden="true" />;
  if (kind === 'cloud') return <CloudSun className={className} aria-hidden="true" />;
  return <Sun className={className} aria-hidden="true" />;
}

/** Compact pill for a day header: icon, temperature range and rain chance. */
export function WeatherChip({
  forecast,
  place,
  className,
}: {
  forecast: DailyForecast;
  place?: string;
  className?: string;
}) {
  const describe = useWeatherDescription();
  const label = describe(forecast, place);
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full bg-info-soft px-2.5 py-1 text-xs font-bold text-info tabular-nums',
        className,
      )}
    >
      <WeatherIcon forecast={forecast} className="size-3.5" />
      {temperatureRange(forecast)}
      {forecast.rain !== null && forecast.rain >= 0.3 && (
        <span className="inline-flex items-center gap-0.5 font-semibold opacity-80">
          <Droplets className="size-3" aria-hidden="true" />
          {Math.round(forecast.rain * 100)}%
        </span>
      )}
    </span>
  );
}

/** One tile per trip day; days without a forecast say why instead of showing nothing. */
export function ForecastStrip({
  days,
  loading,
}: {
  days: { date: string; result: WeatherResult | undefined; pending: boolean }[];
  loading?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const describe = useWeatherDescription();
  return (
    <ul aria-label={t('weather.title')} className="flex gap-2 overflow-x-auto pb-1">
      {days.map(({ date, result, pending }) => {
        const forecast = result?.forecast;
        const day = formatPlanDay(date, i18n.language);
        return (
          <li
            key={date}
            aria-label={forecast ? `${day}: ${describe(forecast)}` : `${day}: ${t('weather.none')}`}
            className="grid w-[4.5rem] shrink-0 justify-items-center gap-1 rounded-xl bg-surface-muted px-1.5 py-2 text-center"
          >
            <span className="text-[11px] font-semibold text-muted-foreground capitalize">
              {day}
            </span>
            {pending || loading ? (
              <span className="h-9 w-10 animate-pulse rounded-md bg-surface-sunken" />
            ) : forecast ? (
              <>
                <WeatherIcon forecast={forecast} className="size-5 text-info" />
                <span className="text-xs font-bold text-ink tabular-nums">
                  {temperatureRange(forecast)}
                </span>
              </>
            ) : (
              <span className="py-1 text-[11px] leading-tight text-muted-foreground">
                {t('weather.noneShort')}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Provider credit line, required by the forecast licence. */
export function WeatherCredit({
  credits,
  stale,
  className,
}: {
  credits: Credit[];
  stale?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  if (!credits.length && !stale) return null;
  return (
    <p className={cn('text-[11px] text-muted-foreground', className)}>
      {t('weather.source')}{' '}
      {credits.map((credit, index) => (
        <span key={credit.text}>
          {index > 0 && ', '}
          {credit.url ? (
            <a
              href={credit.url}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-2 hover:text-foreground"
            >
              {credit.text}
            </a>
          ) : (
            credit.text
          )}
        </span>
      ))}
      {stale && ` · ${t('weather.stale')}`}
    </p>
  );
}
