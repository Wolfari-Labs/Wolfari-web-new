import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, MapPinOff, Plus, X } from 'lucide-react';
import { CalendarDays, Clock, MapPin } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { hasWeather, useForecasts } from '@/features/weather/queries';
import { ForecastStrip, WeatherCredit } from '@/features/weather/weather-view';
import { cn } from '@/lib/utils';
import { formatDuration, formatPlanDay } from '../format';
import { activityDate, type Stop } from '../itinerary-model';
import type { Coordinate, PlaceResult } from '../plan-repository';
import { isVersionConflict, useSelectPlace, useStopPhoto } from '../queries';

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

/** A licensed photo for the detail card, with the line that credits it. */
interface PhotoCredit {
  url: string;
  credit: string;
  /** Page of the original photo (author and licence). */
  href?: string;
}

function NumberBadge({ number, onPhoto = false }: { number: number; onPhoto?: boolean }) {
  return (
    <span
      className={cn(
        'grid size-7 shrink-0 place-items-center rounded-full bg-primary text-[13px] font-extrabold text-primary-foreground',
        onPhoto && 'ring-2 ring-white/80',
      )}
    >
      {number}
    </span>
  );
}

/** Floating card over a map: what this place is, and the weather on the days that matter. */
export function DetailCard({
  title,
  subtitle,
  image,
  badge,
  point,
  dates,
  timeZone,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string | null;
  image?: PhotoCredit | null;
  /** Route number of a trip stop, shown before the name. */
  badge?: number;
  point: Coordinate | null;
  dates: string[];
  timeZone: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const forecastDates = dates.filter((date) => hasWeather(date, timeZone));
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
      {image ? (
        <figure className="relative h-44 overflow-hidden rounded-t-2xl bg-surface-muted">
          <img
            src={image.url}
            alt=""
            loading="lazy"
            className="absolute inset-0 size-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/10" />
          <figcaption className="absolute inset-x-0 bottom-0 grid gap-1 p-4 text-white">
            <span className="flex items-center gap-2">
              {badge !== undefined && <NumberBadge number={badge} onPhoto />}
              <h3 className="text-lg leading-tight font-extrabold drop-shadow-sm">{title}</h3>
            </span>
            {subtitle && <span className="truncate text-sm text-white/85">{subtitle}</span>}
            <a
              href={image.href}
              target="_blank"
              rel="noreferrer"
              className="w-fit max-w-full truncate text-[10px] text-white/70 underline-offset-2 hover:text-white hover:underline"
            >
              {t('tripMap.detail.photo', { credit: image.credit })}
            </a>
          </figcaption>
        </figure>
      ) : null}
      <button
        type="button"
        onClick={onClose}
        aria-label={t('tripMap.detail.close')}
        className={cn(
          'absolute top-3 right-3 grid size-8 place-items-center rounded-full shadow-sm',
          image
            ? 'bg-black/40 text-white backdrop-blur hover:bg-black/60'
            : 'bg-surface/90 text-foreground hover:bg-surface-muted',
        )}
      >
        <X className="size-4" aria-hidden="true" />
      </button>
      <div className="grid gap-4 p-4">
        {!image && (
          <div className="flex items-start gap-2.5 pr-8">
            {badge !== undefined && <NumberBadge number={badge} />}
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-ink">{title}</h3>
              {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
            </div>
          </div>
        )}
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
  tripId,
  stop,
  dates,
  timeZone,
  onClose,
  children,
}: {
  tripId: string;
  stop: Stop;
  /** Every trip day, to number the days. */
  dates: string[];
  timeZone: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const photo = useStopPhoto(tripId, stop);
  return (
    <DetailCard
      title={stop.location.name}
      subtitle={stop.location.address}
      image={
        photo
          ? { url: photo.thumbnail_url, credit: photo.attribution, href: photo.source_url }
          : null
      }
      badge={stop.number}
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
      image={
        photo
          ? { url: photo.thumbnail_url, credit: photo.attribution, href: photo.source_url }
          : null
      }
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
