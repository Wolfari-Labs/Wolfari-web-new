import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Link2Off, Plus } from 'lucide-react';
import { CalendarDays, Clock3, MapPin, Users } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { formatPlanDay } from '@/features/plan/format';
import { isApiError } from '@/lib/api/client';
import { formatTripRange } from '@/lib/format';
import { useSharedTrip } from '../queries';

/**
 * What anyone with a trip's public link sees (`/share/:shareId`): the days and places, read only.
 * No sign-in; nothing about money or who the members are.
 */
export function SharedTripPage() {
  const { t, i18n } = useTranslation();
  const { shareId = '' } = useParams();
  const shared = useSharedTrip(shareId);

  if (shared.isPending)
    return (
      <div
        className="mx-auto grid max-w-3xl gap-4 px-4 py-12"
        role="status"
        aria-label={t('common.loading')}
      >
        <Skeleton className="h-28 rounded-[22px]" />
        <Skeleton className="h-64 rounded-[22px]" />
      </div>
    );
  if (shared.isError)
    return (
      <div className="mx-auto max-w-xl px-4 py-20">
        {isApiError(shared.error, 'RESOURCE_NOT_FOUND') ? (
          <EmptyState
            icon={<Link2Off className="size-6" aria-hidden="true" />}
            title={t('share.page.goneTitle')}
            body={t('share.page.goneBody')}
            action={
              <Button asChild>
                <Link to="/">{t('nav.home')}</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState error={shared.error} onRetry={() => void shared.refetch()} />
        )}
      </div>
    );

  const trip = shared.data;
  return (
    <article className="mx-auto grid max-w-3xl gap-6 px-4 py-10 sm:px-6 sm:py-14">
      {/* A shared plan is for the people it was sent to, not for search engines. */}
      <meta name="robots" content="noindex" />
      <header className="grid gap-3">
        <p className="text-xs font-bold tracking-[0.08em] text-primary uppercase">
          {t('share.page.eyebrow')}
        </p>
        <h1 className="text-[32px] leading-tight font-extrabold tracking-[-0.03em] text-ink">
          {trip.name}
        </h1>
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm font-semibold text-muted-foreground">
          <li className="inline-flex items-center gap-1.5">
            <CalendarDays className="size-4" aria-hidden="true" />
            {formatTripRange(trip.start_at, trip.end_at, trip.timezone, i18n.language)}
          </li>
          <li className="inline-flex items-center gap-1.5">
            <Users className="size-4" aria-hidden="true" />
            {t('share.page.travellers', { count: trip.member_count })}
          </li>
        </ul>
        {trip.description && <p className="text-[15px] text-ink">{trip.description}</p>}
        {trip.places.length > 0 && (
          <ul aria-label={t('share.page.places')} className="flex flex-wrap gap-1.5">
            {trip.places.map((place) => (
              <li
                key={place}
                className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-sm font-semibold text-primary-soft-foreground"
              >
                <MapPin className="size-3.5" aria-hidden="true" />
                {place}
              </li>
            ))}
          </ul>
        )}
      </header>

      <ol className="grid gap-4">
        {trip.days.map((day, index) => (
          <li key={day.date} className="rounded-[22px] border border-border bg-surface p-5">
            <h2 className="text-base font-extrabold text-ink">
              {t('share.page.day', {
                day: index + 1,
                date: formatPlanDay(day.date, i18n.language, {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                }),
              })}
            </h2>
            {day.items.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">{t('share.page.freeDay')}</p>
            ) : (
              <ul className="mt-3 grid gap-3">
                {day.items.map((item, position) => (
                  <li key={position} className="flex gap-3">
                    <span className="inline-flex w-14 shrink-0 items-start gap-1 pt-0.5 text-xs font-bold text-muted-foreground tabular-nums">
                      {item.time && (
                        <>
                          <Clock3 className="mt-px size-3" aria-hidden="true" />
                          {item.time}
                        </>
                      )}
                    </span>
                    <span className="grid min-w-0 gap-0.5">
                      <span className="font-semibold text-ink">{item.title}</span>
                      {item.place && (
                        <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
                          <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                          {item.place}
                        </span>
                      )}
                      {item.note && <span className="text-sm text-ink/80">{item.note}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] bg-primary-soft/50 p-5">
        <p className="text-sm font-semibold text-ink">{t('share.page.cta')}</p>
        <Button asChild className="rounded-xl">
          <Link to={`/app?draft=${encodeURIComponent(trip.name)}`}>
            <Plus aria-hidden="true" />
            {t('share.page.ctaButton')}
          </Link>
        </Button>
      </div>
    </article>
  );
}
