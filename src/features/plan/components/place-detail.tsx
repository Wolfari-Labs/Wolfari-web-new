import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Check, Clock, MapPin, MapPinOff, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { inForecastWindow, useForecasts } from '@/features/weather/queries';
import { ForecastStrip, WeatherCredit } from '@/features/weather/weather-view';
import { cn } from '@/lib/utils';
import { formatDuration, formatPlanDay } from '../format';
import { activityDate, type Stop } from '../itinerary-model';
import type { Coordinate, PlaceResult } from '../plan-repository';
import { isVersionConflict, useSelectPlace } from '../queries';

/** A place in a side list: its route number, or a photo for a suggestion. */
export function PlaceRow({
  number,
  image,
  title,
  detail,
  active,
  missing,
  onClick,
}: {
  number?: number;
  image?: string;
  title: string;
  detail: string;
  active: boolean;
  missing?: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-surface-muted',
        active && 'bg-primary-soft hover:bg-primary-soft',
      )}
    >
      {number !== undefined ? (
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-[13px] font-extrabold text-primary-foreground">
          {number}
        </span>
      ) : image ? (
        <img src={image} alt="" className="size-10 shrink-0 rounded-[10px] object-cover" />
      ) : (
        <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-accent-soft text-accent">
          <MapPin className="size-4" aria-hidden="true" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold text-ink">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{detail}</span>
      </span>
      {missing && (
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
          <MapPinOff className="size-3.5" aria-hidden="true" />
          {t('tripMap.noCoordinates')}
        </span>
      )}
    </button>
  );
}

/** Floating card over a map: what this place is, and the weather on the days that matter. */
export function DetailCard({
  title,
  subtitle,
  image,
  point,
  dates,
  timeZone,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string | null;
  image?: { url: string; credit: string };
  point: Coordinate | null;
  dates: string[];
  timeZone: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const forecastDates = dates.filter((date) => inForecastWindow(date, timeZone));
  const forecasts = useForecasts(
    forecastDates.map((date) => ({ date, point })),
    timeZone,
  );
  const results = forecasts.map((query) => query.data);
  const credits = results.find((result) => result?.credits.length)?.credits ?? [];
  return (
    <section
      aria-label={t('tripMap.detail.label', { name: title })}
      className="absolute inset-x-6 bottom-6 z-10 max-h-[calc(100%-6rem)] overflow-y-auto rounded-2xl border border-border bg-surface shadow-pop sm:right-auto sm:w-[24rem]"
    >
      {image && (
        <figure className="relative">
          <img src={image.url} alt="" className="h-36 w-full rounded-t-2xl object-cover" />
          <figcaption className="absolute right-2 bottom-2 max-w-[80%] truncate rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] text-white">
            {image.credit}
          </figcaption>
        </figure>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label={t('tripMap.detail.close')}
        className="absolute top-3 right-3 grid size-8 place-items-center rounded-full bg-surface/90 text-foreground shadow-sm hover:bg-surface-muted"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
      <div className="grid gap-4 p-4">
        <div className="pr-8">
          <h3 className="text-base font-extrabold text-ink">{title}</h3>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {children}
        {point && (
          <div className="grid gap-1.5">
            <h4 className="text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
              {t('weather.title')}
            </h4>
            {forecastDates.length ? (
              <>
                <ForecastStrip
                  days={forecastDates.map((date, index) => ({
                    date,
                    result: results[index],
                    pending: Boolean(forecasts[index]?.isPending && forecasts[index]?.isFetching),
                  }))}
                />
                <WeatherCredit credits={credits} stale={results.some((result) => result?.stale)} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t('weather.window')}</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** A trip stop: the days it is planned on, and the weather there on those days. */
export function StopDetail({
  stop,
  dates,
  timeZone,
  onClose,
  children,
}: {
  stop: Stop;
  /** Every trip day, to number the days. */
  dates: string[];
  timeZone: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  return (
    <DetailCard
      title={stop.location.name}
      subtitle={stop.location.address}
      point={stop.coordinate}
      dates={stop.dates.length ? stop.dates : dates}
      timeZone={timeZone}
      onClose={onClose}
    >
      <div>
        <h4 className="mb-1.5 text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
          {t('tripMap.detail.inTrip')}
        </h4>
        {stop.dates.length ? (
          <ul className="grid gap-1 text-sm">
            {stop.dates.map((date) => {
              const count = stop.activities.filter(
                (activity) => activityDate(activity, timeZone) === date,
              ).length;
              return (
                <li key={date} className="flex items-center gap-2">
                  <CalendarDays
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-ink">
                    {t('tripMap.dayNumber', { number: dates.indexOf(date) + 1 })}
                  </span>
                  <span className="text-muted-foreground capitalize">
                    {formatPlanDay(date, i18n.language)}
                  </span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {t('tripMap.activities', { count })}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t('tripMap.detail.notScheduled')}</p>
        )}
      </div>
      {children}
    </DetailCard>
  );
}

/** A suggestion from the catalogue: photo, kind, suggested time, and a way to add it. */
export function PlaceIdea({
  tripId,
  place,
  canAdd,
  added,
  dates,
  timeZone,
  onClose,
}: {
  tripId: string;
  place: PlaceResult;
  canAdd: boolean;
  added: boolean;
  dates: string[];
  timeZone: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const select = useSelectPlace(tripId);
  const photo = place.hero_image;
  return (
    <DetailCard
      title={place.name}
      subtitle={[place.category_label, place.province_name ?? place.address]
        .filter(Boolean)
        .join(' · ')}
      image={photo ? { url: photo.thumbnail_url, credit: photo.attribution } : undefined}
      point={place.coordinates}
      dates={dates}
      timeZone={timeZone}
      onClose={onClose}
    >
      {place.typical_duration_min !== undefined && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Clock className="size-4" aria-hidden="true" />
          {t('tripMap.detail.duration', {
            duration: formatDuration(place.typical_duration_min * 60, t),
          })}
        </p>
      )}
      {added ? (
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-success">
          <Check className="size-4" aria-hidden="true" />
          {t('tripMap.detail.already')}
        </p>
      ) : (
        canAdd && (
          <Button
            size="sm"
            loading={select.isPending}
            className="justify-self-start rounded-full"
            onClick={() =>
              select.mutate(place.selection_token, {
                onSuccess: () =>
                  toast({
                    title: t('tripMap.detail.added', { name: place.name }),
                    tone: 'success',
                  }),
                onError: (error) =>
                  toast({
                    title: t(
                      isVersionConflict(error) ? 'itinerary.conflict' : errorMessageKey(error),
                    ),
                    tone: 'error',
                  }),
              })
            }
          >
            <Plus aria-hidden="true" />
            {t('tripMap.detail.add')}
          </Button>
        )
      )}
    </DetailCard>
  );
}
