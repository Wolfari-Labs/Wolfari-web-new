import { useTranslation } from 'react-i18next';
import { Pause, Play, Square } from 'lucide-react';
import { Pencil } from '@/components/brand/icons';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatFlightDay, money } from '../format';
import type { Airports } from '../airports';
import { smoothPath } from '../chart-model';
import { isBelow, isLive, routeOf, type Abilities } from '../price-watch-model';
import type { Observation, PriceWatch, WatchCommand } from '../price-watch-repository';
import { useObservations } from '../queries';
import { CheckNotice } from './check-status';
import { CityPair, PlaneMark } from './city-pair';
import { PriceHistory } from './price-history';

const CABINS = { ECONOMY: 1, PREMIUM_ECONOMY: 1, BUSINESS: 1, FIRST: 1 };

/**
 * The flight day, e.g. "Thứ Ba, 5 thg 1". A return, extra passengers or another cabin are added
 * only when they differ from the usual one-way ticket for one adult in economy.
 */
function WatchFacts({ watch }: { watch: PriceWatch }) {
  const { t, i18n } = useTranslation();
  const query = watch.normalized_query;
  const { adults, children, infants } = query.passengers;
  const cabin = query.cabin_class as keyof typeof CABINS | null;
  const usualPeople = adults === 1 && !children && !infants;
  const facts = [
    [query.departure_date, query.return_date]
      .flatMap((day) => (day ? [formatFlightDay(day, i18n.language)] : []))
      .join(' – '),
    query.journey_type === 'ONE_WAY' ? null : t(`priceWatch.journey.${query.journey_type}`),
    usualPeople
      ? null
      : [
          t('priceWatch.people.adults', { count: adults }),
          children ? t('priceWatch.people.children', { count: children }) : null,
          infants ? t('priceWatch.people.infants', { count: infants }) : null,
        ]
          .filter(Boolean)
          .join(', '),
    cabin && cabin in CABINS && cabin !== 'ECONOMY' ? t(`priceWatch.cabin.${cabin}`) : null,
  ].filter(Boolean);
  return <p>{facts.join(' · ')}</p>;
}

/** Where the watch stands: how far the fare is from the alert price, or why it is not checked. */
function WatchState({
  watch,
  latest,
  open,
}: {
  watch: PriceWatch;
  latest: Observation | undefined;
  /** The open ticket already shows the alert price above its chart. */
  open: boolean;
}) {
  const { t, i18n } = useTranslation();
  if (watch.status !== 'ACTIVE') return <p>{t(`priceWatch.status.${watch.status}`)}</p>;
  if (latest && isBelow(latest.price, watch.threshold_price))
    return <p className="font-semibold text-success">{t('priceWatch.card.below')}</p>;
  const gap = latest ? BigInt(latest.price) - BigInt(watch.threshold_price) : 0n;
  if (gap <= 0n && open) return null;
  return (
    <p>
      {gap > 0n
        ? t('priceWatch.card.gap', { amount: money(gap, i18n.language) })
        : t('priceWatch.card.alertAt', { amount: money(watch.threshold_price, i18n.language) })}
    </p>
  );
}

/** The recent fares as one small smooth line; the chart inside the ticket has the numbers. */
function Sparkline({ fares }: { fares: number[] }) {
  if (fares.length < 2) return null;
  // Every few fares are enough at this size; the latest one is always kept.
  const every = Math.ceil(fares.length / 20);
  const kept = fares.filter((_, index) => (fares.length - 1 - index) % every === 0);
  const low = Math.min(...kept);
  const span = Math.max(...kept) - low || 1;
  const line = smoothPath(
    kept.map((fare, index) => [
      (index / (kept.length - 1)) * 116 + 2,
      31 - ((fare - low) / span) * 28,
    ]),
  );
  const cheaper = (kept.at(-1) ?? 0) <= (kept[0] ?? 0);
  return (
    <svg
      viewBox="0 0 120 34"
      aria-hidden="true"
      className={cn('h-[26px] w-[92px] @2xl/prices:h-[34px] @2xl/prices:w-[120px]', {
        'text-success': cheaper,
        'text-warning': !cheaper,
      })}
    >
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * One watch as a boarding pass: both places, the day, where the fare stands and the latest fare on
 * the stub. Pressing it opens its fare history and actions inside the same ticket.
 */
export function WatchCard({
  airports,
  watch,
  timeZone,
  allowed,
  open,
  busy,
  onToggle,
  onEdit,
  onCommand,
}: {
  airports: Airports;
  watch: PriceWatch;
  timeZone: string;
  allowed: Abilities;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onCommand: (command: WatchCommand) => void;
}) {
  const { t, i18n } = useTranslation();
  const observations = useObservations(watch);
  const first = observations.data?.pages[0];
  const latest = first?.items[0];
  const { origin, destination } = watch.normalized_query;
  const titleId = `watch-${watch.id}`;
  const panelId = `${titleId}-history`;
  const live = isLive(watch);
  const city = (code: string) => airports.get(code)?.city ?? code;
  const actions = [
    allowed.edit && { key: 'edit', icon: Pencil, run: onEdit },
    allowed.pause && { key: 'pause', icon: Pause, run: () => onCommand('pause') },
    allowed.resume && { key: 'resume', icon: Play, run: () => onCommand('resume') },
    allowed.stop && { key: 'stop', icon: Square, run: () => onCommand('stop') },
  ].filter((action) => action !== false) as {
    key: 'edit' | 'pause' | 'resume' | 'stop';
    icon: typeof Pencil;
    run: () => void;
  }[];

  return (
    <li>
      <article
        aria-labelledby={titleId}
        className={cn(
          'overflow-hidden rounded-[22px] border border-border bg-surface transition-[border-color,box-shadow] duration-200 has-[h3_button:hover]:shadow-[0_8px_24px_rgb(15_58_69/0.08)]',
          open && 'border-primary/45',
        )}
      >
        <header className="group relative grid grid-cols-[minmax(0,1fr)_9.125rem] @2xl/prices:min-h-32 @2xl/prices:grid-cols-[minmax(13rem,27%)_minmax(0,1fr)_13rem]">
          <div
            className={cn(
              'relative isolate col-span-full h-28 overflow-hidden @2xl/prices:col-span-1 @2xl/prices:h-auto',
              !live && 'opacity-60 saturate-50',
            )}
          >
            <CityPair
              origin={origin}
              destination={destination}
              className="-z-10 transition-transform duration-500 ease-out group-hover:scale-[1.04] motion-reduce:transform-none"
            />
            <span className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-linear-to-t from-[rgb(6_24_30/0.78)] to-transparent px-4.5 pt-10 pb-3 text-2xl leading-[30px] font-extrabold tracking-[0.02em] text-white">
              <span aria-hidden="true">{origin}</span>
              <PlaneMark className="size-6 transition-transform duration-300 ease-out group-hover:translate-x-1.5 motion-reduce:transform-none" />
              <span aria-hidden="true">{destination}</span>
            </span>
          </div>

          <div className="grid min-w-0 content-center gap-0.5 px-4 py-3.5 text-[13px] leading-[18px] text-muted-foreground @2xl/prices:px-6">
            <h3
              className={cn(
                'text-base leading-6 font-bold @2xl/prices:text-lg @2xl/prices:leading-[26px]',
                live ? 'text-ink' : 'text-muted-foreground',
              )}
            >
              {/* The button's reach covers the whole ticket head. */}
              <button
                type="button"
                id={titleId}
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                onClick={onToggle}
                className="text-left outline-none after:absolute after:inset-0 after:z-10 after:rounded-[21px] focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
              >
                <span aria-hidden="true">
                  {city(origin)} {t('priceWatch.to')} {city(destination)}
                </span>
                <span className="sr-only">{routeOf(watch, airports, t('priceWatch.to'))}</span>
              </button>
            </h3>
            <WatchFacts watch={watch} />
            <WatchState watch={watch} latest={latest} open={open} />
            {first && <CheckNotice check={first.check} watch={watch} />}
          </div>

          <div className="relative grid content-center justify-items-end gap-1 border-l-2 border-dashed border-border px-4 py-3.5 before:absolute before:-top-2.5 before:-left-2.5 before:size-[18px] before:rounded-full before:border before:border-border before:bg-background after:absolute after:-bottom-2.5 after:-left-2.5 after:size-[18px] after:rounded-full after:border after:border-border after:bg-background @2xl/prices:justify-items-start @2xl/prices:gap-2 @2xl/prices:px-6">
            {observations.isPending ? (
              <Skeleton className="h-7 w-28" />
            ) : observations.isError ? (
              <p className="text-sm text-muted-foreground">{t('priceWatch.card.priceError')}</p>
            ) : latest ? (
              <>
                <p
                  className={cn(
                    'text-lg leading-[26px] font-extrabold tabular-nums @2xl/prices:text-[22px] @2xl/prices:leading-7',
                    live ? 'text-ink' : 'text-muted-foreground',
                  )}
                >
                  <span className="sr-only">{t('priceWatch.card.latest')}: </span>
                  <span>{money(latest.price, i18n.language)}</span>
                </p>
                <Sparkline
                  fares={(first?.items ?? []).map((item) => Number(item.price)).reverse()}
                />
              </>
            ) : (
              <p className="text-sm font-semibold text-muted-foreground">
                {t('priceWatch.card.noPrice')}
              </p>
            )}
          </div>
        </header>

        {open && (
          <div
            id={panelId}
            className="grid gap-4 border-t border-border p-4 motion-safe:animate-page-in @2xl/prices:px-6 @2xl/prices:py-5"
          >
            <PriceHistory airports={airports} watch={watch} timeZone={timeZone} />
            {actions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {actions.map(({ key, icon: Icon, run }) => (
                  <Button
                    key={key}
                    size="sm"
                    variant={key === 'stop' ? 'ghost' : 'outline'}
                    aria-describedby={titleId}
                    disabled={busy}
                    onClick={run}
                  >
                    <Icon aria-hidden="true" />
                    {t(`priceWatch.card.${key}`)}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
      </article>
    </li>
  );
}
