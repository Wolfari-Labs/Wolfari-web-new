import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, type LucideIcon } from 'lucide-react';
import { Backpack, MapPin, Route, Users, Wallet } from '@/components/brand/icons';
import { MemberAvatar } from '@/features/account/components/profile-avatar';
import { tripDayCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { daysUntilStart, tripCountdown } from '../dashboard-model';
import { useTripMembers, useTripPlaces } from '../queries';
import type { Trip } from '../trips-repository';
import { Cover, LiveDot, SharedPill } from './trip-card';

const shortcuts: { tab: 'itinerary' | 'crew' | 'budget' | 'packing'; Icon: LucideIcon }[] = [
  { tab: 'itinerary', Icon: Route },
  { tab: 'crew', Icon: Users },
  { tab: 'budget', Icon: Wallet },
  { tab: 'packing', Icon: Backpack },
];

const placeTones = [
  'bg-primary text-primary-foreground',
  'bg-accent-soft text-accent-soft-foreground',
  'bg-sun-soft text-sun-soft-foreground',
];

/**
 * Half-circle bites out of the ticket's left and right edges, at mid-height: on phones that is
 * the dashed line between its two rows, so the notches and the perforation meet.
 */
const NOTCH = 12;
const TICKET_NOTCHES = ['left', 'right']
  .map(
    (side) =>
      `radial-gradient(circle at ${side} center, transparent ${NOTCH}px, #000 ${NOTCH + 0.5}px) ${side} / 50.5% 100% no-repeat`,
  )
  .join(', ');

/** One column of the ticket: a small label over a figure and its caption. */
function TicketCell({
  label,
  caption,
  children,
  className,
}: {
  label: string;
  caption: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col items-center justify-center gap-2 border-dashed border-ink/15 px-3 py-4 text-center sm:py-5 dark:border-white/15',
        className,
      )}
    >
      <dt className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="flex min-h-10 items-center justify-center">{children}</dd>
      <dd className="text-[11px] font-bold tracking-[0.1em] text-muted-foreground uppercase">
        {caption}
      </dd>
    </div>
  );
}

function BigNumber({ children }: { children: ReactNode }) {
  return (
    <span className="text-[32px] leading-none font-extrabold tracking-[-0.03em] text-ink tabular-nums sm:text-[38px]">
      {children}
    </span>
  );
}

function More({ count }: { count: number }) {
  return (
    <span className="relative grid size-9 place-items-center rounded-full bg-surface text-[11px] font-bold text-ink ring-2 ring-white/90 dark:ring-surface">
      +{count}
    </span>
  );
}

export function TripSpotlight({ trip, className }: { trip: Trip; className?: string }) {
  const { t, i18n } = useTranslation();
  const members = useTripMembers(trip.id);
  const places = useTripPlaces(trip.id);
  const countdown = tripCountdown(trip);
  const crew = (members.data ?? []).filter((member) => !member.left_at);
  const spots = places.data ?? [];
  const first = new Date(trip.start_at);
  const last = new Date(new Date(trip.end_at).getTime() - 1);
  const totalDays = tripDayCount(trip.start_at, trip.end_at, trip.timezone);
  const day = (date: Date) =>
    date.toLocaleDateString(i18n.language, { day: '2-digit', timeZone: trip.timezone });
  const monthYear = (date: Date) =>
    date.toLocaleDateString(i18n.language, {
      month: 'short',
      year: 'numeric',
      timeZone: trip.timezone,
    });
  const status =
    countdown.kind === 'ongoing' ? 'live' : countdown.kind === 'done' ? 'done' : 'upNext';
  const timing =
    countdown.kind === 'ongoing'
      ? {
          label: t('dashboard.tripDay'),
          value: `${countdown.day}/${countdown.total}`,
          caption: t('dashboard.unitDays'),
        }
      : countdown.kind === 'done'
        ? {
            label: t('dashboard.travelled'),
            value: totalDays,
            caption: t('dashboard.unitDays'),
          }
        : {
            label: t('dashboard.startsIn'),
            value: Math.max(0, daysUntilStart(trip)),
            caption: t('dashboard.unitDays'),
          };

  return (
    <article
      className={cn(
        'group relative isolate overflow-hidden rounded-[28px] bg-ink shadow-[0_12px_48px_rgb(var(--shadow-color)/0.18)] transition duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] focus-within:ring-3 focus-within:ring-ring hover:shadow-[0_20px_64px_rgb(var(--shadow-color)/0.26)]',
        className,
      )}
    >
      <Cover
        trip={trip}
        large
        className="transition-transform duration-[1400ms] ease-out group-hover:scale-[1.04]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-linear-to-b from-black/25 via-black/10 to-black/55"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-linear-to-tr from-primary/45 via-transparent to-transparent"
      />
      <div className="pointer-events-none relative flex min-h-[440px] flex-col p-4 sm:min-h-[500px] sm:p-8">
        <div className="flex flex-wrap items-start gap-2">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/35 px-3.5 py-2 text-[11px] font-bold tracking-[0.1em] text-white uppercase backdrop-blur-md">
            {status === 'live' && <LiveDot />}
            {t(`dashboard.status.${status}`)}
          </span>
          <SharedPill trip={trip} />
          <nav
            aria-label={t('dashboard.shortcuts')}
            className="pointer-events-auto relative z-10 ml-auto flex gap-2"
          >
            {shortcuts.map(({ tab, Icon }) => (
              <Link
                key={tab}
                to={`/app/trips/${trip.id}/${tab}`}
                aria-label={t(`workspace.tabs.${tab}`)}
                title={t(`workspace.tabs.${tab}`)}
                className="grid size-10 place-items-center rounded-full border border-white/25 bg-black/30 text-white backdrop-blur-md transition-colors hover:bg-white hover:text-primary sm:size-11"
              >
                <Icon className="size-[18px]" aria-hidden="true" />
              </Link>
            ))}
          </nav>
        </div>

        <div className="mt-auto pt-16">
          <h2 className="max-w-5xl text-[clamp(2.6rem,7.5vw,6.25rem)] leading-[0.92] font-extrabold tracking-[-0.045em] break-words text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.35)]">
            <Link
              to={`/app/trips/${trip.id}`}
              className="pointer-events-auto after:absolute after:inset-0 focus-visible:outline-none"
            >
              {trip.name}
            </Link>
          </h2>
          {trip.description && (
            <p className="mt-3 line-clamp-1 max-w-2xl text-sm text-white/90 sm:text-base">
              {trip.description}
            </p>
          )}

          {/* Ticket notches are cut out of the card, so the cover shows through them. */}
          <div
            style={{ mask: TICKET_NOTCHES, WebkitMask: TICKET_NOTCHES }}
            className="relative mt-6 rounded-[22px] border border-white/60 bg-white/78 backdrop-blur-xl dark:border-white/10 dark:bg-surface/80"
          >
            <dl className="grid grid-cols-2 md:grid-cols-[1fr_1.35fr_1fr_1fr]">
              <TicketCell
                label={t('dashboard.buddies')}
                caption={members.isPending ? '…' : t('dashboard.travelers', { count: crew.length })}
              >
                <span className="flex -space-x-2">
                  {crew.slice(0, 4).map((member) => (
                    <MemberAvatar
                      member={member}
                      key={member.id}
                      name={member.display_name ?? '?'}
                      className="size-9 text-[11px] ring-white/90 dark:ring-surface"
                    />
                  ))}
                  {crew.length > 4 && <More count={crew.length - 4} />}
                </span>
              </TicketCell>

              <TicketCell
                label={t('dashboard.tripDates')}
                caption={t('trips.days', { count: totalDays })}
                className="border-l"
              >
                <span className="flex items-center gap-3 sm:gap-5">
                  {[first, last].map((date, index) => (
                    <span key={index} className="contents">
                      {index === 1 && (
                        <ArrowRight className="size-4 text-primary" aria-hidden="true" />
                      )}
                      <time
                        dateTime={date.toISOString()}
                        className="flex flex-col items-center gap-1"
                      >
                        <BigNumber>{day(date)}</BigNumber>
                        <span className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                          {monthYear(date)}
                        </span>
                      </time>
                    </span>
                  ))}
                </span>
              </TicketCell>

              <TicketCell
                label={timing.label}
                caption={timing.caption}
                className="border-t md:border-t-0 md:border-l"
              >
                <BigNumber>{timing.value}</BigNumber>
              </TicketCell>

              <TicketCell
                label={t('dashboard.places')}
                caption={
                  places.isPending
                    ? '…'
                    : spots.length
                      ? t('dashboard.destinations', { count: spots.length })
                      : t('dashboard.noPlaces')
                }
                className="border-t border-l md:border-t-0"
              >
                <span className="flex -space-x-2">
                  {spots.length === 0 ? (
                    <span className="grid size-9 place-items-center rounded-full border-2 border-dashed border-primary/40 text-primary">
                      <MapPin className="size-4" aria-hidden="true" />
                    </span>
                  ) : (
                    spots.slice(0, 3).map((place, index) => (
                      <span
                        key={place.id}
                        title={place.name}
                        className={cn(
                          'relative grid size-9 place-items-center rounded-full text-xs font-bold ring-2 ring-white/90 dark:ring-surface',
                          placeTones[index],
                        )}
                      >
                        {index === 0 ? (
                          <MapPin className="size-4" aria-hidden="true" />
                        ) : (
                          place.name.charAt(0).toLocaleUpperCase(i18n.language)
                        )}
                      </span>
                    ))
                  )}
                  {spots.length > 3 && <More count={spots.length - 3} />}
                </span>
              </TicketCell>
            </dl>
          </div>
        </div>
      </div>
    </article>
  );
}
