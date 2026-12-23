import { useRef, useState, type ReactNode } from 'react';
import { useRepositories } from '@/app/repositories';
import { useTranslation } from 'react-i18next';
import { Check, MapPinOff, Plus, RefreshCw, X } from 'lucide-react';
import { CalendarDays, Clock, MapPin } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { errorMessageKey } from '@/components/ui/states';
import { toast } from '@/components/ui/toaster';
import { hasWeather, isPastDay, useForecasts } from '@/features/weather/queries';
import { ForecastStrip, WeatherCredit } from '@/features/weather/weather-view';
import { cn } from '@/lib/utils';
import { isApiError } from '@/lib/api/client';
import { formatDuration, formatPlanDay } from '../format';
import { activityDate, type Stop } from '../itinerary-model';
import type { Coordinate, PlaceResult } from '../plan-repository';
import { isVersionConflict, useSelectPlace, useStopPhoto } from '../queries';

export function PlaceThumbnail({ image, large = false }: { image?: string; large?: boolean }) {
  const [failed, setFailed] = useState<string>();
  const size = large ? 'size-12' : 'size-10';
  return image && image !== failed ? (
    <img
      src={image}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(image)}
      className={cn('shrink-0 rounded-[10px] bg-surface-muted object-cover', size)}
    />
  ) : (
    <span
      className={cn(
        'grid shrink-0 place-items-center rounded-[10px]',
        size,
        large ? 'bg-primary-soft text-primary' : 'bg-accent-soft text-accent',
      )}
    >
      <MapPin className={large ? 'size-5' : 'size-4'} aria-hidden="true" />
    </span>
  );
}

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
      title={[title, detail].filter(Boolean).join(' · ')}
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
      ) : (
        <PlaceThumbnail image={image} />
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
  image: photo,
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
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const image = failedPhoto === photo?.url ? undefined : photo;
  // Start on upcoming dates. Historical observations only load after the user asks for them.
  const available = dates.filter((date) => hasWeather(date, timeZone));
  const pageSize = 4;
  const [offset, setOffset] = useState<number | null>(null);
  const firstUpcoming = available.findIndex((date) => !isPastDay(date, timeZone));
  const from =
    offset === null ? firstUpcoming : Math.min(offset, Math.max(available.length - 1, 0));
  const forecastDates = from < 0 ? [] : available.slice(from, from + pageSize);
  const forecasts = useForecasts(
    forecastDates.map((date) => ({ date, point })),
    timeZone,
  );
  const results = forecasts.map((query) => query.data);
  const credits = results.find((result) => result?.credits.length)?.credits ?? [];
  return (
    <section
      aria-label={t('tripMap.detail.label', { name: title })}
      className="absolute bottom-11 left-6 z-10 flex max-h-[max(6rem,min(50%,calc(100%-14rem)))] w-[min(24rem,calc(100%-3rem))] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-pop max-lg:bottom-7 max-lg:left-3 max-lg:max-h-[min(56%,22rem)] max-lg:w-[calc(100%-1.5rem)]"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label={t('tripMap.detail.close')}
        className="absolute top-2 right-2 z-10 grid size-9 place-items-center rounded-full bg-surface/95 text-foreground shadow-sm hover:bg-surface-muted"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
      <div className="min-h-0 overflow-y-auto overscroll-contain [overflow-wrap:anywhere]">
        {image ? (
          <figure className="relative h-28 overflow-hidden rounded-t-2xl bg-surface-muted lg:h-40">
            <img
              onError={() => setFailedPhoto(image.url)}
              src={image.url}
              alt=""
              loading="lazy"
              className="absolute inset-0 size-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/10" />
            <figcaption className="absolute inset-x-0 bottom-0 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 p-4 text-white">
              <span className="flex items-center gap-2 pr-7">
                {badge !== undefined && <NumberBadge number={badge} onPhoto />}
                <h3
                  title={title}
                  className="line-clamp-2 text-lg leading-tight font-extrabold drop-shadow-sm"
                >
                  {title}
                </h3>
              </span>
              {subtitle && (
                <span title={subtitle} className="truncate text-sm text-white/85">
                  {subtitle}
                </span>
              )}
              <a
                href={image.href || undefined}
                target="_blank"
                rel="noreferrer"
                className="w-fit max-w-full truncate text-[10px] text-white/70 underline-offset-2 hover:text-white hover:underline"
              >
                {t('tripMap.detail.photo', {
                  credit: image.credit.replace(/^(?:Ảnh|Photo)\s*:\s*/i, ''),
                })}
              </a>
            </figcaption>
          </figure>
        ) : null}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-4">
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
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5">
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
                  {forecasts.some(
                    (query) => isApiError(query.error) && query.error.status === 429,
                  ) && (
                    <p role="status" className="text-xs text-muted-foreground">
                      {t('weather.limited')}
                    </p>
                  )}
                  <WeatherCredit
                    credits={credits}
                    stale={results.some((result) => result?.stale)}
                  />
                  {(from > 0 || from + pageSize < available.length) && (
                    <div className="flex flex-wrap gap-2">
                      {from > 0 && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setOffset(Math.max(0, from - pageSize))}
                        >
                          {t('weather.earlier')}
                        </Button>
                      )}
                      {from + pageSize < available.length && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setOffset(from + pageSize)}
                        >
                          {t('weather.later')}
                        </Button>
                      )}
                    </div>
                  )}
                </>
              ) : available.length ? (
                <Button
                  className="justify-self-start"
                  size="sm"
                  variant="outline"
                  onClick={() => setOffset(0)}
                >
                  {t('weather.observations')}
                </Button>
              ) : (
                <p className="text-sm text-muted-foreground">{t('weather.window')}</p>
              )}
            </div>
          )}
        </div>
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
      key={stop.location.id}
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
  needsRefresh = false,
  added,
  dates,
  timeZone,
  onClose,
}: {
  tripId: string;
  place: PlaceResult;
  canAdd: boolean;
  needsRefresh?: boolean;
  added: boolean;
  dates: string[];
  timeZone: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const select = useSelectPlace(tripId);
  const { plan } = useRepositories();
  const [renewed, setRenewed] = useState<PlaceResult>();
  const [rejected, setRejected] = useState(false);
  const [checking, setChecking] = useState(false);
  const refresh = rejected || (needsRefresh && !renewed);
  const current = renewed ?? place;
  const writing = useRef(false);
  const photo = current.hero_image;
  async function checkPlace() {
    if (writing.current || !canAdd || added || place.provider !== 'WOLFARI') return;
    writing.current = true;
    setChecking(true);
    try {
      const next = await plan.getPlace(tripId, place.id);
      if (next.id !== place.id || next.provider !== place.provider || !next.selection_token)
        throw new Error('Unconfirmed location');
      setRenewed(next);
      setRejected(false);
    } catch {
      toast({ title: t('tripMap.explore.refreshFailed'), tone: 'error' });
    } finally {
      writing.current = false;
      setChecking(false);
    }
  }
  return (
    <DetailCard
      key={`${place.provider}:${place.id}`}
      title={current.name}
      subtitle={[current.category_label, current.address, current.province_name]
        .filter(Boolean)
        .join(' · ')}
      image={
        photo
          ? { url: photo.thumbnail_url, credit: photo.attribution, href: photo.source_url }
          : null
      }
      point={current.coordinates}
      dates={dates}
      timeZone={timeZone}
      onClose={onClose}
    >
      {current.typical_duration_min !== undefined && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Clock className="size-4" aria-hidden="true" />
          {t('tripMap.detail.duration', {
            duration: formatDuration(current.typical_duration_min * 60, t),
          })}
        </p>
      )}
      {added ? (
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-success">
          <Check className="size-4" aria-hidden="true" />
          {t('tripMap.detail.already')}
        </p>
      ) : canAdd && refresh ? (
        place.provider === 'WOLFARI' ? (
          <Button
            size="sm"
            loading={checking}
            className="justify-self-start rounded-full"
            onClick={() => void checkPlace()}
          >
            <RefreshCw aria-hidden="true" />
            {t('tripMap.explore.refresh')}
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">{t('tripMap.explore.searchAgain')}</p>
        )
      ) : (
        canAdd && (
          <Button
            size="sm"
            loading={select.isPending}
            className="justify-self-start rounded-full"
            onClick={() => {
              if (!canAdd || added || writing.current || select.isPending) return;
              writing.current = true;
              select.mutate(current.selection_token, {
                onSettled: () => {
                  writing.current = false;
                },
                onSuccess: () =>
                  toast({
                    title: t('tripMap.detail.added', { name: current.name }),
                    tone: 'success',
                  }),
                onError: (error) => {
                  if (isApiError(error, 'VALIDATION_FAILED') && error.status === 400) {
                    setRejected(true);
                    return;
                  }
                  toast({
                    title: t(
                      isVersionConflict(error) ? 'itinerary.conflict' : errorMessageKey(error),
                    ),
                    tone: 'error',
                  });
                },
              });
            }}
          >
            <Plus aria-hidden="true" />
            {t('tripMap.detail.add')}
          </Button>
        )
      )}
    </DetailCard>
  );
}
