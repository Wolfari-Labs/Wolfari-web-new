import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, CalendarDays, Check, Clock3, Users, Wallet } from 'lucide-react';
import { Badge } from '@/components/ui/card';
import { formatCompactVnd, formatShortDate, formatTripRange, tripDayCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fallbackPhoto, tripCountdown, type Countdown } from '../dashboard-model';
import { useTripCover } from '../queries';
import type { Trip } from '../trips-repository';

const tripPath = (trip: Trip) => `/app/trips/${trip.id}`;

export function Cover({
  trip,
  large = false,
  className,
}: {
  trip: Trip;
  large?: boolean;
  className?: string;
}) {
  const image = useRef<HTMLImageElement>(null);
  const cover = useTripCover(trip.id, trip.cover_image_available);
  const fallback = `/media/img/${fallbackPhoto(trip)}-${large ? 1280 : 640}.webp`;
  useEffect(() => {
    const element = image.current;
    if (!element || !cover.data || !trip.cover_image_available) return;
    const url = URL.createObjectURL(cover.data);
    element.src = url;
    return () => {
      element.src = fallback;
      URL.revokeObjectURL(url);
    };
  }, [cover.data, fallback, trip.cover_image_available]);
  return (
    <img
      ref={image}
      alt=""
      src={fallback}
      loading={large ? 'eager' : 'lazy'}
      fetchPriority={large ? 'high' : 'auto'}
      onError={(event) => {
        if (event.currentTarget.getAttribute('src') !== fallback)
          event.currentTarget.src = fallback;
      }}
      className={cn('absolute inset-0 size-full object-cover', className)}
    />
  );
}

function useCountdownLabel() {
  const { t } = useTranslation();
  return (countdown: Countdown) => {
    switch (countdown.kind) {
      case 'days':
      case 'months':
      case 'years':
        return t(`dashboard.countdown.${countdown.kind}`, { count: countdown.count });
      default:
        return t(`dashboard.countdown.${countdown.kind}`);
    }
  };
}

export function LiveDot({ className }: { className?: string }) {
  return (
    <span className={cn('relative flex size-1.5', className)} aria-hidden="true">
      <span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-75" />
      <span className="relative size-1.5 rounded-full bg-accent" />
    </span>
  );
}

/** Status pill laid over a photo. */
function PhotoPill({ trip, large = false }: { trip: Trip; large?: boolean }) {
  const label = useCountdownLabel();
  const countdown = tripCountdown(trip);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/40 font-bold text-white uppercase backdrop-blur-sm',
        large
          ? 'px-3 py-1.5 text-[10px] tracking-[0.1em]'
          : 'px-2 py-[3px] text-[9px] tracking-[0.06em]',
      )}
    >
      {countdown.kind === 'ongoing' ? (
        <LiveDot />
      ) : countdown.kind === 'done' ? (
        <Check className="size-3" aria-hidden="true" />
      ) : (
        <Clock3 className="size-3" aria-hidden="true" />
      )}
      {label(countdown)}
    </span>
  );
}

export function SharedPill({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  if (trip.current_membership.role === 'OWNER') return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/15 px-2 py-[3px] text-[9px] font-semibold tracking-[0.06em] text-white uppercase backdrop-blur-sm">
      <Users className="size-3" aria-hidden="true" />
      {t('dashboard.shared')}
    </span>
  );
}

/** Status badge on a plain surface (list and archived rows). */
function StatusBadge({ trip }: { trip: Trip }) {
  const label = useCountdownLabel();
  const countdown = tripCountdown(trip);
  const tone =
    countdown.kind === 'ongoing'
      ? 'accent'
      : countdown.kind === 'done' || countdown.kind === 'archived'
        ? 'neutral'
        : 'primary';
  return (
    <Badge tone={tone} className="px-2 py-px text-[10px] font-bold">
      {countdown.kind === 'ongoing' && <LiveDot />}
      {label(countdown)}
    </Badge>
  );
}

function Stat({
  label,
  value,
  className,
}: {
  label: string;
  value: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex min-w-0 flex-col-reverse', className)}>
      <dt className="text-[9px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="truncate text-[13px] font-bold tracking-[-0.01em] text-foreground tabular-nums">
        {value}
      </dd>
    </div>
  );
}

export function TripCard({ trip }: { trip: Trip }) {
  const { t, i18n } = useTranslation();
  const days = tripDayCount(trip.start_at, trip.end_at, trip.timezone);
  return (
    <Link
      to={tripPath(trip)}
      aria-label={trip.name}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm transition duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-pop motion-reduce:hover:translate-y-0"
    >
      <div className="relative h-[140px] shrink-0 overflow-hidden bg-primary-soft">
        <Cover
          trip={trip}
          className="transition-transform duration-[800ms] ease-out group-hover:scale-[1.08]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-linear-to-b from-transparent from-30% to-black/60"
        />
        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <PhotoPill trip={trip} />
          <SharedPill trip={trip} />
        </div>
        <div className="absolute inset-x-3.5 bottom-3.5 text-white">
          <h3 className="line-clamp-2 text-xl leading-tight font-extrabold tracking-[-0.02em]">
            {trip.name}
          </h3>
          {trip.description && (
            <p className="mt-0.5 truncate text-[11px] text-white/80">{trip.description}</p>
          )}
        </div>
      </div>
      <div className="flex flex-1 items-center gap-2 px-4 py-3">
        <dl className="flex min-w-0 flex-1 items-center gap-[18px]">
          <Stat
            label={t('dashboard.starts')}
            value={formatShortDate(trip.start_at, trip.timezone, i18n.language)}
          />
          <Stat label={t('dashboard.statDays')} value={days} />
          {trip.budget_amount && (
            <Stat
              label={t('dashboard.budget')}
              value={formatCompactVnd(trip.budget_amount, i18n.language)}
            />
          )}
        </dl>
        <ArrowUpRight
          aria-hidden="true"
          className="size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
        />
      </div>
    </Link>
  );
}

export function TripRow({ trip, archived = false }: { trip: Trip; archived?: boolean }) {
  const { t, i18n } = useTranslation();
  const live = tripCountdown(trip).kind === 'ongoing';
  return (
    <Link
      to={tripPath(trip)}
      aria-label={trip.name}
      className={cn(
        'group flex items-center gap-3.5 border bg-surface transition-all duration-150 hover:bg-surface-muted',
        archived
          ? 'rounded-xl border-border/70 px-4 py-2.5'
          : 'rounded-[14px] border-border px-4 py-2.5 hover:border-primary/40 hover:shadow-card',
      )}
    >
      <span
        className={cn(
          'relative shrink-0 overflow-hidden bg-primary-soft',
          archived ? 'size-10 rounded-[10px] opacity-70' : 'size-[52px] rounded-xl',
        )}
      >
        <Cover trip={trip} />
        {live && (
          <span className="absolute top-1.5 right-1.5 rounded-full bg-white p-0.5">
            <LiveDot />
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'truncate text-ink',
              archived ? 'text-[13px] font-semibold' : 'text-sm font-bold',
            )}
          >
            {trip.name}
          </span>
          {!archived && <StatusBadge trip={trip} />}
        </span>
        <span className="mt-0.5 flex min-w-0 items-center gap-x-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1 truncate">
            <CalendarDays className="size-[11px] shrink-0" aria-hidden="true" />
            {formatTripRange(trip.start_at, trip.end_at, trip.timezone, i18n.language)}
          </span>
          {!archived && (
            <span className="hidden items-center gap-1 sm:flex">
              <Clock3 className="size-[11px]" aria-hidden="true" />
              {t('trips.days', {
                count: tripDayCount(trip.start_at, trip.end_at, trip.timezone),
              })}
            </span>
          )}
          {!archived && trip.budget_amount && (
            <span className="hidden items-center gap-1 md:flex">
              <Wallet className="size-[11px]" aria-hidden="true" />
              {formatCompactVnd(trip.budget_amount, i18n.language)}
            </span>
          )}
        </span>
      </span>
      <ArrowUpRight
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
      />
    </Link>
  );
}
