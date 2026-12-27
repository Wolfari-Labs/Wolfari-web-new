import { useTranslation } from 'react-i18next';
import { Droplets, Sun } from 'lucide-react';
import { CloudRain, CloudSun } from '@/components/brand/icons';
import { formatPlanDay } from '@/features/plan/format';
import { cn } from '@/lib/utils';
import type { Credit, DailyForecast, WeatherResult } from './weather-repository';
import { dayRain, temperatureRange, useWeatherDescription, weatherKind } from './weather-format';

/** Sun, sun-and-cloud or rain by chance of rain; for a past day, whether it rained. */
function WeatherIcon({ forecast, className }: { forecast: DailyForecast; className?: string }) {
  const kind = weatherKind(forecast);
  if (kind === 'rain' || kind === 'rained')
    return <CloudRain className={className} aria-hidden="true" />;
  if (kind === 'cloud' || kind === 'dry')
    return <CloudSun className={className} aria-hidden="true" />;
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
  const rain = dayRain(forecast);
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
      {rain !== null && rain >= 0.3 && (
        <span className="inline-flex items-center gap-0.5 font-semibold opacity-80">
          <Droplets className="size-3" aria-hidden="true" />
          {!forecast.observed && `${Math.round(rain * 100)}%`}
        </span>
      )}
    </span>
  );
}

/**
 * One tile per trip day; days without a forecast say why instead of showing nothing.
 */
export function ForecastStrip({
  days,
  loading,
  className,
}: {
  days: { date: string; result: WeatherResult | undefined; pending: boolean }[];
  loading?: boolean;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const describe = useWeatherDescription();
  const none = t('weather.noneShort');
  return (
    <ul
      aria-label={t('weather.title')}
      className={cn('flex gap-2 overflow-x-auto pb-1', className)}
    >
      {days.map(({ date, result, pending }) => {
        const forecast = result?.forecast;
        const day = formatPlanDay(date, i18n.language);
        return (
          <li
            key={date}
            aria-label={forecast ? `${day}: ${describe(forecast)}` : `${day}: ${none}`}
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
              <span className="py-1 text-[11px] leading-tight text-muted-foreground">{none}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const siteOf = (credit: Credit) =>
  credit.url && URL.canParse(credit.url) ? new URL(credit.url).hostname : credit.text;

/** Provider credit line, required by the forecast licence: a link beside the forecast itself. */
export function WeatherCredit({
  credits,
  stale,
  short,
  className,
}: {
  credits: Credit[];
  stale?: boolean;
  /** Only the provider's site, still a link, where a whole sentence is too much. */
  short?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  if (!credits.length && !stale) return null;
  return (
    <p className={cn('text-[11px] text-muted-foreground', className)}>
      {!short && `${t('weather.source')} `}
      {credits.map((credit, index) => (
        <span key={credit.text}>
          {index > 0 && ', '}
          {credit.url ? (
            <a
              href={credit.url}
              target="_blank"
              rel="noreferrer"
              title={short ? credit.text : undefined}
              className={cn(
                'underline-offset-2 hover:text-foreground hover:decoration-current',
                short ? 'hover:underline' : 'underline decoration-current/30',
              )}
            >
              {short ? siteOf(credit) : credit.text}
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
